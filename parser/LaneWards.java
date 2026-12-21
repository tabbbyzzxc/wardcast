import java.io.BufferedInputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import skadistats.clarity.event.Insert;
import skadistats.clarity.io.Util;
import skadistats.clarity.model.Entity;
import skadistats.clarity.processor.entities.Entities;
import skadistats.clarity.processor.entities.OnEntityCreated;
import skadistats.clarity.processor.entities.UsesEntities;
import skadistats.clarity.processor.reader.OnMessage;
import skadistats.clarity.processor.reader.OnTickEnd;
import skadistats.clarity.processor.runner.Context;
import skadistats.clarity.processor.runner.SimpleRunner;
import skadistats.clarity.source.InputStreamSource;
import skadistats.clarity.wire.shared.common.proto.CommonNetworkBaseTypes;

/**
 * Reads an unpacked replay from standard input and stops at 10:00, so the rest need not be downloaded. Prints
 * "ward,kind,slot,x,y,z,second", "position,second,slot,x,y" and, as the last lines, "hits,slot,lastHits".
 */
@UsesEntities
public class LaneWards {
    private static final int END = 600;

    @Insert private Context ctx;
    private int lastSecond = Integer.MIN_VALUE;
    private int serverTick;
    private final StringBuilder out = new StringBuilder();
    private final List<Entity> placed = new ArrayList<>();
    private final List<Ward> wards = new ArrayList<>(); // not printed yet

    @OnMessage(CommonNetworkBaseTypes.CNETMsg_Tick.class)
    public void onNetTick(CommonNetworkBaseTypes.CNETMsg_Tick message) {
        serverTick = message.getTick();
    }

    @OnEntityCreated(classPattern = "CDOTA_NPC_Observer_Ward.*")
    public void onWard(Entity ward) {
        placed.add(ward); // read at the end of the tick, when all its fields are there
    }

    @OnTickEnd
    public void onTickEnd(boolean synthetic) {
        if (placed.isEmpty() && ctx.getTick() % 10 != 0) return;
        Entities entities = ctx.getProcessor(Entities.class);
        Entity rules = find(entities, "CDOTAGamerulesProxy");
        Entity players = find(entities, "CDOTA_PlayerResource");
        if (rules == null || players == null) return;

        for (Entity ward : placed) wards.add(new Ward(ward));
        placed.clear();

        // Wards can be placed before the horn, when the start time is not known yet.
        float start = rules.getProperty("m_pGameRules.m_flGameStartTime");
        if (start <= 0) return;
        for (Ward ward : wards) ward.print(start);
        wards.clear();

        int second = (int) Math.floor(GameTime.now(rules, serverTick) - start);
        if (second <= lastSecond || second < 0) return;
        lastSecond = second;
        if (second >= END) finish(entities);

        for (int slot = 0; slot < 10; slot++) {
            Integer handle = players.getProperty("m_vecPlayerTeamData." + Util.arrayIdxToString(slot) + ".m_hSelectedHero");
            Entity hero = handle == null ? null : entities.getByHandle(handle);
            if (hero != null) print("position,%d,%d,%.1f,%.1f%n", second, slot, coordinate(hero, "X"), coordinate(hero, "Y"));
        }
    }

    private class Ward {
        final String kind;
        final int slot;
        final float x, y, z, created;

        Ward(Entity ward) {
            kind = ward.getDtClass().getDtName().endsWith("_TrueSight") ? "sentry" : "observer";
            slot = ward.<Integer>getProperty("m_nPlayerOwnerID") / 2; // player IDs count in twos
            x = coordinate(ward, "X");
            y = coordinate(ward, "Y");
            z = coordinate(ward, "Z");
            created = ward.getProperty("m_flCreateTime");
        }

        void print(float start) {
            LaneWards.this.print("ward,%s,%d,%.1f,%.1f,%.1f,%d%n", kind, slot, x, y, z, (int) Math.floor(created - start));
        }
    }

    private static Entity find(Entities entities, String name) {
        return entities.stream().filter(Entities.byDtName(name)).findFirst().orElse(null);
    }

    private static float coordinate(Entity entity, String axis) {
        int cell = entity.getProperty("CBodyComponent.m_cell" + axis);
        float offset = entity.getProperty("CBodyComponent.m_vec" + axis);
        return cell + offset / 128f;
    }

    private void print(String format, Object... values) {
        out.append(String.format(Locale.ROOT, format, values));
    }

    private void finish(Entities entities) {
        String[] teams = {"CDOTA_DataRadiant", "CDOTA_DataDire"};
        for (int slot = 0; slot < 10; slot++) {
            Entity team = find(entities, teams[slot / 5]);
            int hits = team.getProperty("m_vecDataTeam." + Util.arrayIdxToString(slot % 5) + ".m_iLastHitCount");
            print("hits,%d,%d%n", slot, hits);
        }
        System.out.print(out);
        System.out.flush();
        System.exit(0);
    }

    public static void main(String[] args) throws Exception {
        new SimpleRunner(new InputStreamSource(new BufferedInputStream(System.in, 1 << 16))).runWith(new LaneWards());
        System.exit(2); // the match ended before 10:00
    }
}
