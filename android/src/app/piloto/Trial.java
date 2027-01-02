package app.piloto;

// Decisões puras: os testes na JVM e o APK usam as mesmas regras.
final class Trial {
    static final long QUICK = 30000, QUEUE = 120000, MINIMUM = 12000;
    static final String WAIT = "waiting", DRAW = "running", OK = "done", VISIBLE = "visible",
        STOP = "cancelled", LATE = "timeout", FAIL = "error", BLOCK = "blocked", LOST = "lost";
    static final String CALLED="queue_hidden", OPEN="queue_visible";
    static boolean active(String state) { return WAIT.equals(state) || DRAW.equals(state); }

    static String guard(int battery, int thermal, boolean lowMemory) {
        return guard(battery,thermal,lowMemory,false);
    }
    static String guard(int battery,int thermal,boolean lowMemory,boolean noImage) {
        if (thermal < 0 || thermal > 6) return "Sem leitura térmica do Android. Confira o estado mais tarde.";
        if (thermal >= 4) return "Restrição térmica do Android: " + thermal(thermal) + ". Aguarde a normalização antes de testar.";
        if (!noImage && thermal >= 2) return "Restrição térmica do Android: " + thermal(thermal) +
            ". É um nível do sistema, não uma medição em °C. Desenho pausado por proteção. Use a sessão sem imagem ou teste só a fila.";
        if (battery < 0) return "Não foi possível conferir a bateria. Tente de novo mais tarde.";
        if (battery < 20) return "Bateria abaixo de 20%. Carregue um pouco e repita.";
        if (lowMemory) return "Pouca memória disponível. Tente mais tarde.";
        return "";
    }

    static String verdict(boolean hiddenStart, boolean hiddenEnd, boolean sameVisit) {
        return hiddenStart && hiddenEnd && sameVisit ? OK : VISIBLE;
    }

    static String title(String state, boolean scheduled) {
        switch (state) {
            case WAIT: return scheduled ? "Na fila do Android" : "Agora minimize o app";
            case DRAW: return "Criando a amostra";
            case CALLED: return "Fila confirmada em segundo plano";
            case OPEN: return "Fila acionada com o app aberto";
            case OK: return "Teste concluído";
            case VISIBLE: return "Imagem pronta · repita minimizado";
            case STOP: return "Teste cancelado";
            case LATE: return "Tempo de espera encerrado";
            case BLOCK: return "Teste não iniciado";
            case LOST: return "O teste foi interrompido";
            default: return "Não foi possível concluir";
        }
    }

    static String elapsed(long ms) {
        if (ms < 0) return "não medido";
        if (ms < 1000) return ms + " ms";
        return ms/1000 + "," + (ms % 1000)/100 + " s";
    }

    static String thermal(int value) {
        switch (value) {
            case 0: return "normal";
            case 1: return "leve";
            case 2: return "moderado";
            case 3: return "severo";
            case 4: return "crítico";
            case 5: return "emergência";
            case 6: return "desligamento";
            default: return "indisponível";
        }
    }
}
