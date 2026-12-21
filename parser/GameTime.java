import skadistats.clarity.model.Entity;

/** The time on the game's own clock, which stands still during pauses. It includes the time before the horn. */
final class GameTime {
    // Game time runs on the server tick; the replay tick starts later.
    static float now(Entity rules, int serverTick) {
        if (rules.hasProperty("m_pGameRules.m_fGameTime")) return rules.getProperty("m_pGameRules.m_fGameTime");
        boolean paused = rules.getProperty("m_pGameRules.m_bGamePaused");
        int tick = paused ? rules.<Integer>getProperty("m_pGameRules.m_nPauseStartTick") : serverTick;
        int pausedTicks = rules.getProperty("m_pGameRules.m_nTotalPausedTicks");
        return (tick - pausedTicks) / 30.0f;
    }
}
