import { DailyHub } from '@/components/play/daily-games'
import { DemoFlag } from '@/components/shell'
import { loadPlayBoards } from '@/lib/play/boards'
import { ukDateISO } from '@/lib/play/clock'
import { PLAY_COPY } from '@/lib/play/copy'
import { buildDaily } from '@/lib/play/daily'
import { pageMetadata } from '@/lib/seo'

export const metadata = pageMetadata({
  title: 'Daily games',
  description: 'Higher or lower, order these five, and who is number 1. The same puzzle for everyone on the UK date.',
  path: '/games',
  indexable: false,
})

export default async function GamesPage() {
  const today = ukDateISO()
  const boards = await loadPlayBoards()
  const daily = buildDaily(boards, today)
  const demo = Boolean(daily.higher?.demo || daily.order?.demo || daily.clue?.demo || boards.some((board) => board.demo))
  return (
    <article>
      <DailyHub
        initialDate={today}
        summary={{ higher: daily.higher?.category ?? null, order: daily.order?.category ?? null, clue: daily.clue?.category ?? null }}
      >
        <p className="dek">{PLAY_COPY.sameDay} {PLAY_COPY.device}</p>
        <p>{PLAY_COPY.sound}</p>
        <DemoFlag on={demo} />
      </DailyHub>
    </article>
  )
}
