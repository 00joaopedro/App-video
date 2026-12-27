// A credencial é da máquina, não da conta web. Nenhum campo de seleção.
use native_tls::{Certificate, TlsConnector};
use serde::{Deserialize, Serialize};
use std::{
    env, fs,
    io::{Read, Write},
    net::TcpStream,
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};
use tungstenite::{
    client::IntoClientRequest, client_tls_with_config, protocol::WebSocketConfig, Connector,
    Message,
};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
const MAX_PNG: u64 = 4 * 1024 * 1024;

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Job {
    prompt: String,
    width: u32,
    height: u32,
}
impl Job {
    fn parse(data: &str) -> Result<Self> {
        let job: Self = serde_json::from_str(data)?;
        if !matches!(
            (job.width, job.height),
            (768, 768) | (1024, 576) | (576, 1024)
        ) || job.prompt.trim().is_empty()
            || job.prompt.encode_utf16().count() > 1200
            || job.prompt.contains('\0')
        {
            return Err("Pedido inválido".into());
        }
        Ok(job)
    }
}

#[derive(Debug, PartialEq)]
enum Ready {
    Available,
    Waiting,
    Stopped,
}
impl Ready {
    fn from_code(code: Option<i32>) -> Result<Self> {
        match code {
            Some(0) => Ok(Self::Available),
            Some(20) => Ok(Self::Stopped),
            Some(21) => Ok(Self::Waiting),
            _ => Err("Diagnóstico local indisponível".into()),
        }
    }
}

struct Config {
    endpoint: String,
    token: String,
    tls: TlsConnector,
    python: String,
    script: String,
}
impl Config {
    fn load() -> Result<Self> {
        let endpoint = env::var("AGENT_URL")?;
        let token = env::var("AGENT_TOKEN")?;
        if !endpoint.starts_with("wss://")
            || !endpoint.ends_with("/v1/image")
            || endpoint.contains(['@', '?', '#'])
            || token.len() != 64
            || !token.bytes().all(|b| b.is_ascii_hexdigit())
        {
            return Err("Configuração inválida".into());
        }
        let ca = Certificate::from_pem(&fs::read(env::var("AGENT_CA")?)?)?;
        let tls = TlsConnector::builder()
            .disable_built_in_roots(true)
            .add_root_certificate(ca)
            .min_protocol_version(Some(native_tls::Protocol::Tlsv12))
            .build()?;
        Ok(Self {
            endpoint,
            token,
            tls,
            python: env::var("ENGINE_PYTHON")?,
            script: env::var("ENGINE_SCRIPT")?,
        })
    }

    // Programa fixado pelo dono. Sem shell, sem URL ou argumentos do pedido,
    // sem repassar variáveis de sessão, banco ou autenticação ao motor.
    fn engine(&self) -> Command {
        let mut command = Command::new(&self.python);
        command.arg(&self.script).env_clear();
        for key in [
            "PATH",
            "SystemRoot",
            "USERPROFILE",
            "HOME",
            "TEMP",
            "TMP",
            "LD_LIBRARY_PATH",
            "MODEL_DIR",
            "AGENT_STATE",
            "LOCALAPPDATA",
            "CUDA_PATH",
            "CUDA_VISIBLE_DEVICES",
        ] {
            if let Some(value) = env::var_os(key) {
                command.env(key, value);
            }
        }
        command
    }

    // Indisponibilidade é um estado local, não uma tentativa na carteira.
    fn availability(&self) -> Result<Ready> {
        let mut child = self
            .engine()
            .arg("--ready")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()?;
        let until = Instant::now() + Duration::from_secs(12);
        while Instant::now() < until {
            if let Some(status) = child.try_wait()? {
                return Ready::from_code(status.code());
            }
            thread::sleep(Duration::from_millis(70));
        }
        let _ = child.kill();
        let _ = child.wait();
        Err("Leitura local expirou".into())
    }

    fn render(&self, job: Job) -> Result<Vec<u8>> {
        let mut command = self.engine();
        let mut child = command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()?;
        let mut output = child.stdout.take().ok_or("stdout")?.take(MAX_PNG + 1);
        let mut input = child.stdin.take().ok_or("stdin")?;
        let (tx, rx) = std::sync::mpsc::channel();
        thread::spawn(move || {
            let mut buf = Vec::new();
            let result = (|| -> Result<Vec<u8>> {
                input.write_all(&serde_json::to_vec(&job)?)?;
                drop(input);
                output.read_to_end(&mut buf)?;
                if buf.len() as u64 > MAX_PNG || !buf.starts_with(b"\x89PNG\r\n\x1a\n") {
                    return Err("PNG".into());
                }
                Ok(buf)
            })();
            let _ = tx.send(result.ok());
        });
        let until = Instant::now() + Duration::from_secs(255);
        let result = rx.recv_timeout(Duration::from_secs(255)).ok().flatten();
        if let Some(bytes) = result {
            while Instant::now() < until {
                if let Some(status) = child.try_wait()? {
                    return if status.success() {
                        Ok(bytes)
                    } else {
                        Err("Motor".into())
                    };
                }
                thread::sleep(Duration::from_millis(50));
            }
        }
        let _ = child.kill();
        let _ = child.wait();
        Err("Motor sem resultado válido dentro do limite".into())
    }

    fn run(&self) -> Result<()> {
        let mut req = self.endpoint.as_str().into_client_request()?;
        let host = req.uri().host().ok_or("host")?;
        let port = req.uri().port_u16().unwrap_or(443);
        let tcp = TcpStream::connect((host, port))?;
        tcp.set_read_timeout(Some(Duration::from_secs(50)))?;
        tcp.set_write_timeout(Some(Duration::from_secs(20)))?;
        req.headers_mut()
            .insert("authorization", format!("Bearer {}", self.token).parse()?);
        let config = WebSocketConfig::default()
            .max_message_size(Some(16384))
            .max_frame_size(Some(16384));
        let (mut ws, _) = client_tls_with_config(
            req,
            tcp,
            Some(config),
            Some(Connector::NativeTls(self.tls.clone())),
        )?;
        // Não exibir prompt nem oferecer aprovação por pedido.
        ws.send(Message::Text("ready:d1".into()))?;
        let data = match ws.read()? {
            Message::Text(data) => data,
            Message::Close(Some(frame))
                if u16::from(frame.code) == 1000 && frame.reason.as_str() == "idle" =>
            {
                thread::sleep(Duration::from_secs(3));
                return Ok(());
            }
            _ => return Err("Atribuição".into()),
        };
        let png = self.render(Job::parse(data.as_str())?)?;
        ws.send(Message::Binary(png.into()))?;
        match ws.read()? {
            Message::Close(Some(frame)) if u16::from(frame.code) == 1000 => Ok(()),
            _ => Err("Sem confirmação".into()),
        }
    }
}

fn main() {
    let once = match env::args().skip(1).collect::<Vec<_>>().as_slice() {
        [] => false,
        [arg] if arg == "--once" => true,
        _ => {
            eprintln!("Uso: image-agent [--once]");
            std::process::exit(2);
        }
    };
    let Ok(config) = Config::load() else {
        eprintln!("Confira WSS, certificado, credencial e motor.");
        std::process::exit(2);
    };
    loop {
        match config.availability() {
            Ok(Ready::Available) => {}
            Ok(Ready::Stopped) => break,
            Ok(Ready::Waiting) => {
                if once {
                    std::process::exit(21);
                }
                thread::sleep(Duration::from_secs(5));
                continue;
            }
            Err(_) => {
                eprintln!("Sem diagnóstico confiável. Confira --diagnose e --benchmark.");
                if once {
                    std::process::exit(2);
                }
                thread::sleep(Duration::from_secs(15));
                continue;
            }
        }
        let ok = config.run().is_ok();
        if !ok {
            eprintln!("Sem confirmação. Confira conexão e motor local.");
        }
        if once {
            std::process::exit(if ok { 0 } else { 1 });
        }
        if !ok {
            thread::sleep(Duration::from_secs(5));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn require_local_admission() {
        assert_eq!(Ready::from_code(Some(0)).unwrap(), Ready::Available);
        assert_eq!(Ready::from_code(Some(20)).unwrap(), Ready::Stopped);
        assert_eq!(Ready::from_code(Some(21)).unwrap(), Ready::Waiting);
        assert!(Ready::from_code(Some(1)).is_err());
        assert!(Ready::from_code(None).is_err());
    }
    #[test]
    fn only_render_parameters() {
        assert!(Job::parse(r#"{"prompt":"céu", "width":768, "height":768}"#).is_ok());
        assert!(
            Job::parse(r#"{"prompt":"x","width":768,"height":768,"account":"cliente"}"#).is_err()
        );
        assert!(Job::parse(r#"{"prompt":"x","width":8192,"height":8192}"#).is_err());
        assert!(Job::parse(r#"{"prompt":"  ","width":576,"height":1024}"#).is_err());
    }
}
