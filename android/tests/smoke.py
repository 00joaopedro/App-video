"""Somente em emulador descartável, sem convites ou pedidos reais."""
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

def adb(*args):
    return subprocess.check_output(["adb", *args], timeout=20, text=True).replace("\r", "").strip()

def shell(*args):
    return adb("shell", *args)

def find(label, click=True, seconds=18):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        try:
            data = shell("uiautomator", "dump", "/data/local/tmp/e1-window.xml")
            if "ERROR" not in data:
                tree = ET.fromstring(shell("cat", "/data/local/tmp/e1-window.xml"))
                for node in tree.iter("node"):
                    attr = node.attrib
                    if attr.get("text","").startswith(label) or attr.get("class") == label:
                        x,y,u,v = map(int,re.findall(r"\d+",attr["bounds"]))
                        if min(u-x,v-y) < 2:
                            continue
                        if click:
                            shell("input","tap",str((x+u)//2),str((y+v)//2))
                        return
        except (ET.ParseError, subprocess.CalledProcessError):
            pass
        time.sleep(.4)
    raise AssertionError("Não encontrou: "+label)

if __name__ == "__main__":
    if shell("getprop","ro.kernel.qemu") != "1":
        raise RuntimeError("Use somente um emulador Android descartável.")
    apk = Path(__file__).resolve().parents[1] / "build" / "plataforma-teste.apk"
    adb("install","-r",str(apk))
    shell("am","start","-W","-n","app.piloto.lab/app.piloto.Studio")
    find("Testar sem servidor")
    find("Criar amostra")
    find("Escreva uma",False)
    find("android.widget.EditText")
    shell("input","text","Belem")
    shell("input","keyevent","KEYCODE_BACK")
    find("9:16")
    find("Criar amostra")
    find("576 × 1024",False)
    shell("input","swipe","400","800","400","260","250")
    find("Salvar na galeria")
    find("PNG salvo",False)
    shell("am","force-stop","app.piloto.lab")
    shell("am","start","-W","-n","app.piloto.lab/app.piloto.Studio")
    find("Testar em segundo plano")
    find("Iniciar teste rápido")
    find("Agora minimize",False,seconds=6)
    shell("input","keyevent","KEYCODE_HOME")
    time.sleep(10)
    shell("am","start","-W","-n","app.piloto.lab/app.piloto.Studio")
    find("Teste concluído",False)
    find("Copiar resumo")
    print("APK: abertura, validação, retrato, prévia e gravação concluídos")
