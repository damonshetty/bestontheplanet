'use client'

import { useRef, useState, type ReactNode } from 'react'

import { pngCaption, pngFilename } from '@/lib/charts/png'

function renderPng(svg: SVGSVGElement, lines: string[]): Promise<Blob> {
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  const view = clone.viewBox.baseVal
  if (!clone.getAttribute('width') && view?.width) clone.setAttribute('width', String(view.width))
  if (!clone.getAttribute('height') && view?.height) clone.setAttribute('height', String(view.height))
  const xml = new XMLSerializer().serializeToString(clone)
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }))
    const image = new Image()
    image.onload = () => {
      const header = 156
      const width = 1200
      const chartWidth = 1104
      const chartHeight = image.width > 0 ? image.height * (chartWidth / image.width) : 360
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = Math.ceil(header + chartHeight + 48)
      const context = canvas.getContext('2d')
      if (!context) {
        URL.revokeObjectURL(url)
        reject(new Error('Canvas is not available.'))
        return
      }
      context.fillStyle = '#100e0c'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.fillStyle = '#f0c14d'
      context.fillRect(48, 32, 132, 8)
      context.font = '600 22px sans-serif'
      context.fillText(lines[0], 48, 72)
      context.fillStyle = '#f6f1e8'
      context.font = '600 36px sans-serif'
      context.fillText(lines[1], 48, 118)
      context.drawImage(image, 48, header, chartWidth, chartHeight)
      context.fillStyle = '#cfc4b4'
      context.font = '20px sans-serif'
      context.fillText(`${lines[2]} · ${lines[3]}`, 48, canvas.height - 22)
      canvas.toBlob((blob) => {
        URL.revokeObjectURL(url)
        if (!blob) reject(new Error('The PNG could not be built.'))
        else resolve(blob)
      }, 'image/png')
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('The chart picture could not be read.'))
    }
    image.src = url
  })
}

export function ChartCard({
  title,
  description,
  demo,
  children,
}: {
  title: string
  description: string
  demo: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [note, setNote] = useState('')

  async function download() {
    const svg = ref.current?.querySelector('svg')
    if (!svg) {
      setNote('This chart has no picture to save.')
      return
    }
    try {
      const blob = await renderPng(svg, pngCaption({ title, demo }))
      const link = document.createElement('a')
      const url = URL.createObjectURL(blob)
      link.href = url
      link.download = pngFilename(title)
      link.click()
      URL.revokeObjectURL(url)
      setNote('Saved a PNG.')
    } catch {
      setNote('The PNG could not be saved in this browser.')
    }
  }

  async function share() {
    const url = new URL(window.location.href).toString()
    try {
      await navigator.clipboard.writeText(url)
      setNote('Copied the page link.')
    } catch {
      setNote(url)
    }
  }

  return (
    <section className="chart-card section">
      <div className="chart-card-head">
        <h2>{title}</h2>
        <div className="chart-actions">
          <button type="button" onClick={download}>
            Download PNG
          </button>
          <button type="button" onClick={share}>
            Copy link
          </button>
        </div>
      </div>
      <p className="meta">{description}</p>
      {demo ? <p className="meta">Fictional demonstration. The marks come from logged demonstration rows.</p> : null}
      <div ref={ref}>{children}</div>
      {note ? <p className="meta">{note}</p> : null}
    </section>
  )
}
