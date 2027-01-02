package app.piloto;

import java.io.*;
import java.util.*;
import org.json.JSONObject;

public class Contract {
    interface Check { void run() throws Exception; }

    static void mustFail(Check action) throws Exception {
        try { action.run(); }
        catch (IOException | IllegalArgumentException expected) { return; }
        throw new AssertionError("Entrada indevida aceita");
    }

    public static void main(String[] args) throws Exception {
        for (String ip : new String[]{"10.0.2.2","192.168.1.2","172.31.20.5","127.0.0.1"})
            assert ip.equals(Rules.host("https://" + ip + ":3000"));
        for (String remote : new String[]{"http://10.0.0.1:3000","https://8.8.8.8:443","https://192.168.1.1:90000",
             "https://172.32.0.1:1","https://10.0.0.1:1/a","https://10.0.0.1:1#b","https://10.0.0.1@evil.org:1",
             "https://10.0.0.01:1","https://127.0.0.2:1","https://10.0.999.1:1","https://10.1:2"})
            mustFail(() -> Rules.host(remote));
        assert Rules.valid("a".repeat(1200)) && Rules.valid("🌇");
        assert !Rules.valid("a".repeat(1201)) && !Rules.valid("\ud800") && !Rules.valid("  ") && !Rules.valid("\0");
        assert Arrays.equals(Rules.size("1:1"), new int[]{768,768});
        assert Arrays.equals(Rules.size("9:16"), new int[]{576,1024});
        assert Arrays.equals(Rules.size("16:9"), new int[]{1024,576});
        mustFail(() -> Rules.size("4:3"));
        mustFail(() -> Rules.id("1-1-1-1-1"));
        mustFail(() -> Rules.id("../../account"));
        assert Rules.read(new ByteArrayInputStream(new byte[8193]),8193).length == 8193;
        mustFail(() -> Rules.read(new ByteArrayInputStream(new byte[8193]),8192));
        assert Rules.terminal("completed") && Rules.terminal("failed") && !Rules.terminal("processing") && !Rules.terminal("queued");
        assert Trial.verdict(true,true,true).equals(Trial.OK);
        for (int mask=0;mask<7;mask++) assert Trial.verdict((mask&1)!=0,(mask&2)!=0,(mask&4)!=0).equals(Trial.VISIBLE);
        assert Trial.active(Trial.WAIT) && Trial.active(Trial.DRAW) && !Trial.active(Trial.OK);
        assert !Trial.guard(19,0,false).isEmpty() && !Trial.guard(-1,0,false).isEmpty();
        assert Trial.guard(20,1,false).isEmpty() && !Trial.guard(69,2,false).isEmpty();
        assert !Trial.guard(69,0,true).isEmpty();
        for (int status=2;status<=6;status++) {
            assert !Trial.guard(65,status,false).isEmpty();
            assert Trial.guard(65,status,false,true).isEmpty()==(status<4);
        }
        assert !Trial.guard(65,-1,false,true).isEmpty();
        assert !Trial.guard(65,7,false,true).isEmpty();
        assert !Trial.guard(65,3,true,true).isEmpty();
        assert !Trial.active(Trial.CALLED) && !Trial.active(Trial.OPEN);
        assert Trial.elapsed(320).equals("320 ms");
        assert Trial.elapsed(1550).equals("1,5 s");
        System.out.println("Contrato local: OK");
        if (args.length == 0) return;
        Scanner in = new Scanner(System.in);
        JSONObject pair = new JSONObject(in.nextLine());
        String invite = in.nextLine();
        mustFail(() -> new Pilot(new JSONObject(pair.toString()).put("origin", "https://192.168.10.1:3333")));
        Pilot wrong = new Pilot(new JSONObject(in.nextLine()));
        mustFail(() -> wrong.login(invite));
        Pilot api = new Pilot(pair);
        api.login(invite);
        assert api.history().getJSONArray("recent").length() == 0;
        String key = UUID.randomUUID().toString();
        JSONObject job = api.submit("Canal azul ao amanhecer","9:16",key);
        String id = job.getString("id");
        assert job.getString("mode").equals("sample");
        assert api.submit("Canal azul ao amanhecer","9:16",key).getString("id").equals(id);
        mustFail(() -> api.submit("Outra cena","9:16",key));
        JSONObject history = api.history();
        assert history.getInt("available") == 9 && history.getJSONArray("recent").length() == 1;
        assert history.getJSONArray("recent").getJSONObject(0).getString("format").equals("9:16");
        for (int i=0; i<60 && !Rules.terminal(api.status(id).getString("status")); i++) Thread.sleep(200);
        assert api.status(id).getString("status").equals("completed");
        mustFail(() -> api.png(id));
        System.out.println("Amostra finalizada");
        assert "ok".equals(in.nextLine());
        Pilot images = new Pilot(new JSONObject(in.nextLine()));
        images.login(in.nextLine());
        JSONObject real = images.submit("Casa verde no vale","1:1",UUID.randomUUID().toString());
        assert real.getString("mode").equals("image");
        String otherId = real.getString("id");
        System.out.println("Imagem na fila");
        assert "ok".equals(in.nextLine());
        assert images.status(otherId).getString("status").equals("completed");
        assert Arrays.equals(Arrays.copyOf(images.png(otherId),8), new byte[]{-119,80,78,71,13,10,26,10});
        mustFail(() -> api.png(otherId));
        images.logout();
        api.logout();
        try { api.history(); throw new AssertionError("Não revogou a sessão"); }
        catch (Pilot.Refused rejected) { assert rejected.status == 401; }
        System.out.println("HTTPS, convite, fila, idempotência, histórico, entrega de amostra e saída: OK");
    }
}
