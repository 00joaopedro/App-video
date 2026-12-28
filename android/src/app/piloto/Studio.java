package app.piloto;

import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.text.*;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.*;

public final class Studio extends Activity {
    private static final int TEAL = 0xff07594c, INK = 0xff152f29, GRAY = 0xff4b635d;
    private static final String[] FORMATS = {"1:1", "16:9", "9:16"};
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private LinearLayout body;
    private TextView feedback;
    private Pilot api;
    private String lastKey, lastText, lastFormat;
    private boolean busy;
    private String notifyId;
    private interface Task<T> { T run() throws Exception; }
    private interface Show<T> { void accept(T data) throws Exception; }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(0xfff4f8f6);
        scroll.setFillViewport(true);
        body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(22),dp(24),dp(22),dp(36));
        scroll.addView(body);
        scroll.setOnApplyWindowInsetsListener((view,insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        setContentView(scroll);
        screen("Abrindo estúdio");
        run(() -> Vault.restore(this), saved -> {
            if (saved == null) home();
            else { api = saved; history(); }
        }, () -> { Vault.clear(this); home(); message("Peça um novo convite para reconectar."); });
    }

    @Override protected void onDestroy() { io.shutdownNow(); super.onDestroy(); }

    private int dp(int n) { return Math.round(getResources().getDisplayMetrics().density*n); }
    private TextView line(String value, int size, int color) {
        TextView t = new TextView(this);
        t.setText(value);
        t.setTextColor(color);
        t.setTextSize(size);
        t.setPadding(0,dp(6),0,dp(6));
        body.addView(t);
        return t;
    }

    private void screen(String title) {
        View focused = getCurrentFocus();
        if (focused instanceof EditText) {
            getSystemService(android.view.inputmethod.InputMethodManager.class).hideSoftInputFromWindow(focused.getWindowToken(),0);
        }
        body.removeAllViews();
        ((ScrollView)body.getParent()).scrollTo(0,0);
        line("PLATAFORMA   /   PILOTO",12,TEAL).setTypeface(Typeface.DEFAULT_BOLD);
        line(title,29,INK).setTypeface(Typeface.DEFAULT_BOLD);
        feedback = line("",16,0xff9a3818);
        feedback.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        feedback.setVisibility(View.GONE);
    }

    private void message(String value) {
        feedback.setText(value);
        feedback.setVisibility(View.VISIBLE);
        ((ScrollView)body.getParent()).smoothScrollTo(0,0);
    }

    private void action(String text, Runnable task) {
        Button b = new Button(this);
        b.setAllCaps(false);
        b.setText(text);
        b.setTextSize(16);
        b.setTextColor(Color.WHITE);
        b.setMinHeight(dp(52));
        b.setPadding(dp(10),dp(10),dp(10),dp(10));
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(14));
        bg.setColor(TEAL);
        b.setBackground(bg);
        b.setOnClickListener(v -> { if (!busy) task.run(); });
        body.addView(b);
        ((LinearLayout.LayoutParams)b.getLayoutParams()).topMargin = dp(12);
    }

    private EditText input(String name, boolean secret) {
        EditText e = new EditText(this);
        e.setHint(name);
        e.setTextColor(INK);
        e.setHintTextColor(GRAY);
        e.setMinLines(secret ? 1 : 3);
        e.setSaveEnabled(false);
        e.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        e.setImeOptions(android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        e.setInputType(InputType.TYPE_CLASS_TEXT | (secret ? InputType.TYPE_TEXT_VARIATION_PASSWORD :
            InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES));
        e.setFilters(new InputFilter[]{new InputFilter.LengthFilter(secret ? 48 : 1200)});
        body.addView(e);
        return e;
    }

    private <T> void run(Task<T> task, Show<T> then, Runnable failure) {
        if (busy) return;
        busy = true;
        message("Aguarde…");
        io.submit(() -> {
            try {
                T data = task.run();
                runOnUiThread(() -> {
                    if (isDestroyed()) return;
                    busy = false;
                    feedback.setVisibility(View.GONE);
                    try { then.accept(data); } catch (Exception e) { message("Resposta inválida. Confira o histórico."); }
                });
            } catch (Exception e) {
                runOnUiThread(() -> {
                    if (isDestroyed()) return;
                    busy = false;
                    if (failure != null) { failure.run(); return; }
                    if (e instanceof Pilot.Refused) {
                        int code = ((Pilot.Refused)e).status;
                        if (code == 401 && api != null) {
                            forget(); message("Sessão encerrada. Peça outro convite para o mesmo apelido.");
                        } else if (code == 401) message("Convite inválido ou vencido. Confira os 48 caracteres.");
                        else if (code == 409) message("Verifique a fila e o saldo de teste antes de tentar novamente.");
                        else if (code == 400) message("Pedido recusado. Confira a descrição e o formato.");
                        else message("Servidor respondeu " + code + ". Consulte o histórico.");
                    } else message("Não foi possível concluir. Verifique a rede, o certificado e o histórico antes de reenviar.");
                });
            }
        });
    }

    private void home() {
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
        screen("Criar imagem");
        line("Teste o formato e o salvamento neste celular. A demonstração usa uma ilustração, sem IA ou internet.",17,GRAY);
        action("Testar sem servidor", () -> compose(false));
        String state = Device.state(this);
        if (state.isEmpty()) action("Testar em segundo plano", this::deviceTest);
        else {
            line(state,16,TEAL);
            if (Device.ready(this)) action("Ver teste de fundo", () -> run(() -> Device.result(this), b -> preview(b,true), null));
            else action("Conferir teste", this::home);
            action("Cancelar e limpar teste", () -> { Device.clear(this); home(); });
        }
        line("Para usar a fila e o histórico, conecte-se à API na sua rede privada.",16,GRAY);
        action("Conectar ao piloto", () -> startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), 1));
        line("Selecione o arquivo piloto.json preparado pelo responsável. Nunca importe uma chave privada.",14,GRAY);
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request,result,data);
        if (request != 1 || result != RESULT_OK || data == null || data.getData() == null) return;
        Uri file = data.getData();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        if (!"content".equals(file.getScheme())) return;
        run(() -> {
            JSONObject pair = new JSONObject(new String(Rules.read(getContentResolver().openInputStream(file),16384), StandardCharsets.UTF_8));
            if (pair.length() != 2 || pair.has("session")) throw new java.io.IOException();
            return new Pilot(pair);
        }, next -> {
            screen("Confirmar servidor");
            line(next.origin,18,INK);
            line("Confira todos os pares SHA-256 com o terminal do responsável antes de informar seu convite.",16,GRAY);
            line(Rules.fingerprint(next.cert.getEncoded()).replaceAll("(..)(?!$)", "$1:"),15,INK).setTextIsSelectable(true);
            action("Os dados conferem", () -> login(next));
            action("Cancelar", this::home);
        }, () -> message("Arquivo inválido. Confira o IP privado, o certificado e a data do celular."));
    }

    private void deviceTest() {
        screen("Segundo plano");
        line("Conecte o carregador. O celular vai desenhar e compactar uma única amostra 768 × 768. Sem internet, IA ou dados de outras pessoas.",16,GRAY);
        line("Depois de agendar, minimize o app. Volte e toque em Conferir teste. O Android decide quando iniciar, conforme bateria, espaço e estado térmico.",16,GRAY);
        action("Agendar teste local", () -> {
            if (Device.schedule(this)) home();
            else message("O Android recusou o agendamento. Tente de novo mais tarde.");
        });
        action("Cancelar", this::home);
    }

    private void login(Pilot next) {
        screen("Entrar por convite");
        line(next.origin,16,GRAY);
        EditText token = input("Convite individual",true);
        action("Entrar", () -> {
            String code = token.getText().toString().trim();
            token.setText("");
            run(() -> {
                next.login(code);
                Vault.save(this,new JSONObject().put("origin", next.origin)
                    .put("certificate",android.util.Base64.encodeToString(next.cert.getEncoded(),android.util.Base64.NO_WRAP))
                    .put("session",next.cookie));
                return next;
            }, saved -> { api = saved; history(); }, null);
        });
        action("Cancelar", this::home);
    }

    private void compose(boolean online) {
        screen(online ? "Nova imagem" : "Teste local");
        line(online ? "O piloto usa 1 crédito fictício por pedido. Não envie dados pessoais." :
            "Sem IA. O texto muda as cores de uma paisagem fixa e não sai do aparelho.",16,GRAY);
        EditText prompt = input("Descreva uma cena",false);
        line("Formato",16,INK);
        RadioGroup group = new RadioGroup(this);
        for (String f : FORMATS) {
            RadioButton option = new RadioButton(this);
            option.setId(View.generateViewId());
            option.setText(f);
            option.setTextColor(INK);
            option.setMinHeight(dp(48));
            group.addView(option);
        }
        group.check(group.getChildAt(0).getId());
        body.addView(group);
        action(online ? "Enviar pedido" : "Criar amostra", () -> {
            String text = prompt.getText().toString().trim();
            if (!Rules.valid(text)) { message("Escreva uma descrição de até 1.200 caracteres."); return; }
            String format = ((RadioButton)group.findViewById(group.getCheckedRadioButtonId())).getText().toString();
            if (!online) {
                run(() -> Artwork.demo(format,text.hashCode()), image -> preview(image,true), null);
                return;
            }
            if (!text.equals(lastText) || !format.equals(lastFormat)) {
                lastKey = UUID.randomUUID().toString();
                lastText = text;
                lastFormat = format;
            }
            Pilot client = api;
            String key = lastKey;
            run(() -> client.submit(text,format,key), job -> {
                lastKey = lastText = lastFormat = null;
                screen("Pedido confirmado");
                line(job.optString("mode").equals("image") ? "Motor de imagem · requer notebook disponível." :
                    "Amostra do piloto · sem IA.",17,INK);
                line(Rules.label(job.getString("status")) + " · " + format,17,TEAL);
                line("Pode fechar o app. A fila fica no servidor.",16,GRAY);
                if (!Rules.terminal(job.optString("status"))) follow(job.getString("id"));
                action("Ver histórico", this::history);
            }, null);
        });
        action(online ? "Ver histórico" : "Voltar", online ? this::history : this::home);
    }

    private void history() {
        Pilot client = api;
        screen("Meus pedidos");
        action("Atualizar histórico", this::history);
        action("Sair", this::logout);
        run(client::history, data -> {
            screen("Meus pedidos");
            line(data.getString("alias") + " · " + data.getInt("available") + " créditos de teste",16,GRAY);
            action("Nova imagem", () -> compose(true));
            action("Atualizar histórico", this::history);
            if (Vault.prefs(this).contains("watch")) action("Desativar acompanhamento", () -> {
                Watch.stop(this); history();
            });
            JSONArray jobs = data.getJSONArray("recent");
            if (jobs.length() == 0) line("Nenhum pedido nesta conta.",16,GRAY);
            for (int i=0;i<jobs.length();i++) {
                JSONObject job = jobs.getJSONObject(i);
                String id = Rules.id(job.getString("id")), status = job.getString("status");
                String format = job.getString("format");
                boolean image = "image".equals(job.getString("mode"));
                line((image ? "Imagem" : "Amostra sem IA") + " · " + format + " · " + id.substring(0,8),17,INK);
                if (job.optBoolean("expired")) line("Expirou",15,GRAY);
                else {
                    line(Rules.label(status),15,TEAL);
                    if (!Rules.terminal(status)) follow(id);
                    else if ("completed".equals(status)) {
                        if (image) action("Abrir imagem", () -> run(() -> client.image(id,format), b -> preview(b,false), null));
                        else line("Amostra concluída. Este modo não fornece PNG do servidor.",14,GRAY);
                    }
                }
            }
            action("Sair",this::logout);
        }, null);
    }

    private void follow(String id) {
        action("Avisar quando terminar", () -> {
            notifyId = id;
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},7);
            } else watch();
        });
        line("Só o último pedido escolhido. O Android pode adiar o aviso.",14,GRAY);
    }

    private void watch() {
        if ((Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            || !getSystemService(NotificationManager.class).areNotificationsEnabled())
            message("Avisos indisponíveis. Consulte o histórico.");
        else if (Watch.schedule(this,notifyId)) message("Acompanhamento ativado. Para parar, use o histórico.");
        else message("Não foi possível agendar. Consulte o histórico.");
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code,perms,results);
        if (code == 7 && api != null && notifyId != null) watch();
    }

    private void preview(Bitmap image, boolean demo) {
        screen(demo ? "Amostra sem IA" : "Imagem do piloto");
        line(image.getWidth() + " × " + image.getHeight() + " px",16,GRAY);
        ImageView view = new ImageView(this);
        view.setAdjustViewBounds(true);
        view.setMaxHeight(dp(410));
        view.setImageBitmap(image);
        view.setContentDescription(demo ? "Paisagem de teste" : "Imagem do pedido");
        body.addView(view);
        action("Salvar na galeria", () -> run(() -> { Artwork.save(this,image); return true; },
            saved -> message("PNG salvo em Imagens / Plataforma."), () -> message("Não foi possível salvar. Verifique o espaço.")));
        action(demo ? "Voltar" : "Ver histórico", demo ? this::home : this::history);
    }

    private void logout() {
        Watch.stop(this);
        Pilot client = api;
        run(() -> { client.logout(); return true; }, ok -> forget(), () -> {
            forget();
            message("Sessão removida do celular. Sem confirmação do servidor, renove o convite para revogar o acesso.");
        });
    }

    private void forget() {
        Watch.stop(this);
        Vault.clear(this);
        api = null;
        notifyId = lastText = lastFormat = lastKey = null;
        home();
    }
}
