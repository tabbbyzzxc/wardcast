import skadistats.clarity.io.Util;
import skadistats.clarity.model.Entity;
import skadistats.clarity.processor.entities.Entities;
import skadistats.clarity.processor.entities.UsesEntities;
import skadistats.clarity.processor.reader.OnTickEnd;
import skadistats.clarity.processor.runner.Context;
import skadistats.clarity.processor.runner.SimpleRunner;
import skadistats.clarity.source.MappedFileSource;
import skadistats.clarity.event.Insert;
import skadistats.clarity.processor.reader.OnMessage;
import skadistats.clarity.wire.shared.common.proto.CommonNetworkBaseTypes;

/** Prints one line per player per game second: second,slot,steamId,hero,x,y */
@UsesEntities
public class Positions {
    @Insert private Context ctx;
    private int lastSecond = Integer.MIN_VALUE;
    private int serverTick;

    // Game time runs on the server tick; the replay tick starts later.
    @OnMessage(CommonNetworkBaseTypes.CNETMsg_Tick.class)
    public void onNetTick(CommonNetworkBaseTypes.CNETMsg_Tick message) {
        serverTick = message.getTick();
    }

    @OnTickEnd
    public void onTickEnd(boolean synthetic) {
        Entities entities = ctx.getProcessor(Entities.class);
        Entity rules = entities.stream().filter(Entities.byDtName("CDOTAGamerulesProxy")).findFirst().orElse(null);
        Entity players = entities.stream().filter(Entities.byDtName("CDOTA_PlayerResource")).findFirst().orElse(null);
        if (rules == null || players == null) return;

        float start = rules.getProperty("m_pGameRules.m_flGameStartTime");
        if (start <= 0) return;
        float now;
        if (rules.hasProperty("m_pGameRules.m_fGameTime")) {
            now = rules.getProperty("m_pGameRules.m_fGameTime");
        } else {
            boolean paused = rules.getProperty("m_pGameRules.m_bGamePaused");
            int tick = paused ? rules.<Integer>getProperty("m_pGameRules.m_nPauseStartTick") : serverTick;
            int pausedTicks = rules.getProperty("m_pGameRules.m_nTotalPausedTicks");
            now = (tick - pausedTicks) / 30.0f;
        }
        int second = (int) Math.floor(now - start);
        if (second <= lastSecond || second < 0) return;
        lastSecond = second;

        for (int slot = 0; slot < 10; slot++) {
            String idx = Util.arrayIdxToString(slot);
            Integer handle = players.getProperty("m_vecPlayerTeamData." + idx + ".m_hSelectedHero");
            Entity hero = handle == null ? null : entities.getByHandle(handle);
            if (hero == null) continue;
            long steamId = players.getProperty("m_vecPlayerData." + idx + ".m_iPlayerSteamID");
            int cellX = hero.getProperty("CBodyComponent.m_cellX");
            int cellY = hero.getProperty("CBodyComponent.m_cellY");
            float vecX = hero.getProperty("CBodyComponent.m_vecX");
            float vecY = hero.getProperty("CBodyComponent.m_vecY");
            System.out.printf(java.util.Locale.ROOT, "%d,%d,%d,%s,%.1f,%.1f%n", second, slot, steamId,
                    hero.getDtClass().getDtName().replace("CDOTA_Unit_Hero_", ""),
                    cellX + vecX / 128f, cellY + vecY / 128f);
        }
    }

    public static void main(String[] args) throws Exception {
        try (var source = new MappedFileSource(args[0])) {
            new SimpleRunner(source).runWith(new Positions());
        }
    }
}
