import type { Match } from '@/lib/types';

export function MatchStatsTable({ match }: { match: Match }) {
  const batting = match.battingStats ?? [];
  const bowling = match.bowlingStats ?? [];

  if (batting.length === 0 && bowling.length === 0) {
    return (
      <div className="py-12 text-center text-sm text-slate-400">
        Player statistics will appear once deliveries are recorded.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Batting Table */}
      <div>
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-emerald-400">
          Batting Scorecard
        </h3>
        <div className="overflow-x-auto rounded-xl border border-slate-800/80">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-950/80 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Batter</th>
                <th className="px-3 py-2.5 text-right font-semibold">R</th>
                <th className="px-3 py-2.5 text-right font-semibold">B</th>
                <th className="px-3 py-2.5 text-right font-semibold">4s</th>
                <th className="px-3 py-2.5 text-right font-semibold">6s</th>
                <th className="px-4 py-2.5 text-right font-semibold">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {batting.map((player) => (
                <tr key={`${player.innings}-${player.name}`} className="hover:bg-slate-800/30">
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-white">
                      {player.name}
                      {!player.isOut && <span className="ml-1 text-emerald-400">*</span>}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {player.isOut ? (player.dismissal ?? 'out') : 'not out'}
                    </p>
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold tabular-nums text-white">
                    {player.runs}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-slate-300">
                    {player.balls}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-slate-300">
                    {player.fours}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-slate-300">
                    {player.sixes}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-emerald-300">
                    {player.strikeRate.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bowling Table */}
      <div>
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-sky-400">
          Bowling Figures
        </h3>
        <div className="overflow-x-auto rounded-xl border border-slate-800/80">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-950/80 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Bowler</th>
                <th className="px-3 py-2.5 text-right font-semibold">O</th>
                <th className="px-3 py-2.5 text-right font-semibold">R</th>
                <th className="px-3 py-2.5 text-right font-semibold">W</th>
                <th className="px-3 py-2.5 text-right font-semibold">Wd</th>
                <th className="px-4 py-2.5 text-right font-semibold">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {bowling.map((bowler) => (
                <tr key={`${bowler.innings}-${bowler.name}`} className="hover:bg-slate-800/30">
                  <td className="px-4 py-2.5 font-medium text-white">{bowler.name}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-slate-300">
                    {bowler.overs}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-slate-300">
                    {bowler.runsConceded}
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold tabular-nums text-white">
                    {bowler.wickets}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-slate-300">
                    {bowler.wides}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-sky-300">
                    {bowler.economy.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
