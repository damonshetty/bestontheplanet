import { formCalendar, formTally, heatmapSvg, type HeatMatch } from '@/lib/charts/heatmap'
import { formatShortUk } from '@/lib/format'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function FormHeatmap({ matches }: { matches: HeatMatch[] }) {
  const weeks = formCalendar(matches)
  const tally = formTally(matches)
  if (weeks.length === 0) return <p className="empty">No dated verified result to put on a calendar.</p>
  return (
    <div>
      <p className="heat-tally">
        <span className="heat-win">W {tally.wins}</span>
        <span className="heat-loss">L {tally.losses}</span>
        <span className="heat-draw">D {tally.draws}</span>
        {tally.other > 0 ? <span className="heat-other">{tally.other} other</span> : null}
      </p>
      <div className="heat-scroll">
        <div className="heat-layout">
          <div className="heat-days" aria-hidden="true">
            {WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="heat-grid">
            {weeks.flatMap((week) =>
              week.days.map((day, index) =>
                day ? (
                  <span key={day.date} className={`heat-cell heat-${day.outcome}`} title={`${formatShortUk(day.date)}: ${day.label}`}>
                    <span className="sr-only">
                      {formatShortUk(day.date)} {day.label}.{' '}
                    </span>
                    {day.glyph}
                  </span>
                ) : (
                  <span key={`${week.start}-${index}`} className="heat-cell heat-empty" />
                ),
              ),
            )}
          </div>
        </div>
      </div>
      <div className="chart-export" hidden dangerouslySetInnerHTML={{ __html: heatmapSvg(weeks) }} />
    </div>
  )
}
