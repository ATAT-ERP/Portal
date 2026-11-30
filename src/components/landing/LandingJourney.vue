<template>
  <svg
    v-if="geometry"
    class="landing-journey"
    :viewBox="`0 0 ${geometry.width} ${geometry.height}`"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <g class="landing-journey-track">
      <path v-if="geometry.track" :d="geometry.track" />
      <path
        v-for="segment in geometry.dashed"
        :key="segment.index"
        class="landing-journey-dashed"
        :d="segment.path"
      />
    </g>
    <template v-for="(segment, i) in geometry.segments" :key="i">
      <mask
        v-if="segment.dashed"
        :id="`${maskId}-${i}`"
        class="landing-journey-mask"
        maskUnits="userSpaceOnUse"
        x="0"
        y="0"
        :width="geometry.width"
        :height="geometry.height"
      >
        <path
          class="landing-journey-progress"
          :d="segment.path"
          pathLength="1"
          stroke-dasharray="1"
          :style="{ strokeDashoffset: 1 - segmentProgress(segment) }"
        />
      </mask>
      <path
        v-if="segment.dashed"
        class="landing-journey-dashed"
        :d="segment.path"
        :mask="`url(#${maskId}-${i})`"
      />
      <path
        v-else
        class="landing-journey-progress"
        :d="segment.path"
        pathLength="1"
        stroke-dasharray="1"
        :style="{ strokeDashoffset: 1 - segmentProgress(segment) }"
      />
    </template>
    <circle
      v-for="(point, i) in geometry.markers"
      :key="i"
      :cx="point.x"
      :cy="point.y"
    />
  </svg>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue'

const props = defineProps({
  container: { type: HTMLElement, default: null },
  stops: { type: Array, required: true }
})

const defaults = { style: 'rounded', curvature: 28, offset: 48, dashed: false }
const maskId = `journey-${useId()}`
const geometry = shallowRef(null)
const progress = ref(0)
let observed = new Set()
let resizeObserver
let motion
let geometryFrame = 0
let scrollFrame = 0

function connector(from, to, corridor, options) {
  const { style, curvature, offset } = options
  const { top, bottom, width, inset, boxes } = corridor
  const gap = bottom - top
  const dx = to.x - from.x
  const start = `M ${from.x} ${from.y}`
  const direct = `${start} L ${to.x} ${to.y}`

  if (style === 'offset' && gap >= 8) {
    const shift = Math.max(-gap, Math.min(gap, offset))
    const x = Math.max(inset, Math.min(width - inset, (from.x + to.x) / 2 + shift))
    return `${start} V ${top + gap / 4} H ${x} V ${bottom - gap / 4} H ${to.x} V ${to.y}`
  }

  if (Math.abs(dx) < 1) return direct

  if (style === 'straight') {
    const blocked = boxes.some(box => {
      const entry = Math.max(from.y, box.top)
      const exit = Math.min(to.y, box.bottom)
      if (entry >= exit) return false
      const x1 = from.x + dx * (entry - from.y) / (to.y - from.y)
      const x2 = from.x + dx * (exit - from.y) / (to.y - from.y)
      return Math.min(x1, x2) < box.right + inset && Math.max(x1, x2) > box.left - inset
    })
    if (!blocked) return direct
  }

  if (style === 'angular' && gap >= 8) {
    return `${start} V ${top + gap / 4} L ${to.x} ${bottom - gap / 4} V ${to.y}`
  }

  if (style === 'curve' && gap >= 8 && curvature > 0) {
    const handle = Math.min(curvature, gap / 2, Math.abs(dx))
    return `${start} V ${top} C ${from.x} ${top + handle} ${to.x} ${bottom - handle} ${to.x} ${bottom} V ${to.y}`
  }

  const bendY = (top + bottom) / 2
  const radius = style === 'step' ? 0 : Math.min(Math.max(0, curvature), Math.abs(dx) / 2, gap / 2)
  if (radius === 0) return `${start} V ${bendY} H ${to.x} V ${to.y}`
  const turn = Math.sign(dx) * radius
  return `${start} V ${bendY - radius} Q ${from.x} ${bendY} ${from.x + turn} ${bendY} H ${to.x - turn} Q ${to.x} ${bendY} ${to.x} ${bendY + radius} V ${to.y}`
}

function calculateGeometry() {
  geometryFrame = 0
  const container = props.container
  const groups = props.stops.flatMap(stop => {
    const { target, ...options } = stop && Object.hasOwn(stop, 'target') ? stop : { target: stop }
    const elements = [target].flat().map(value => value?.$el ?? value).filter(Boolean)
    return elements.length ? [{ elements, options: { ...defaults, ...options } }] : []
  })
  const targets = new Set(container ? [container, ...groups.flatMap(group => group.elements)] : [])
  for (const target of observed) {
    if (!targets.has(target)) resizeObserver.unobserve(target)
  }
  for (const target of targets) {
    if (!observed.has(target)) resizeObserver.observe(target)
  }
  observed = targets

  if (!container) {
    geometry.value = null
    return
  }

  const bounds = container.getBoundingClientRect()
  const css = getComputedStyle(container)
  const markerRadius = parseFloat(css.getPropertyValue('--journey-marker-radius'))
  const inset = parseFloat(css.getPropertyValue('--journey-stroke-width')) / 2
  const rows = groups.flatMap(({ elements, options }) => {
    const boxes = elements.map(element => {
      const rect = element.getBoundingClientRect()
      const transform = getComputedStyle(element).transform
      // Reveal and hover translations do not change the layout corridors.
      const shift = transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42
      const left = rect.left - bounds.left
      const top = rect.top - bounds.top - shift
      return { left, right: left + rect.width, top, bottom: top + rect.height }
    }).filter(box => box.right > box.left && box.bottom > box.top)
      .sort((a, b) => a.top - b.top || a.left - b.left)

    const groupRows = []
    for (const box of boxes) {
      const row = groupRows.at(-1)
      if (row?.every(item =>
        box.top < item.bottom && (box.left >= item.right || box.right <= item.left)
      )) {
        row.push(box)
      } else {
        groupRows.push([box])
      }
    }
    return groupRows.map(boxes => ({ boxes, options }))
  })

  const segments = []
  for (let i = 1; i < rows.length; i++) {
    const previous = rows[i - 1].boxes
    const { boxes: next, options } = rows[i]

    const sources = previous.map(box => ({
      x: (box.left + box.right) / 2,
      y: box.bottom + (i === 1 && previous.length === 1 ? markerRadius : 0)
    }))
    const destinations = next.map(box => ({ x: (box.left + box.right) / 2, y: box.top }))
    const top = Math.max(...sources.map(point => point.y))
    const bottom = Math.min(...destinations.map(point => point.y))
    if (top >= bottom) continue

    function addSegment(from, to, top, bottom) {
      const corridor = { top, bottom, width: bounds.width, inset, boxes: [...previous, ...next] }
      const path = connector(from, to, corridor, options)
      segments.push({ from, to, path, dashed: options.dashed, index: segments.length })
    }

    if (sources.length > 1 && destinations.length > 1) {
      // A junction links consecutive rows of cards without crossing separate branches.
      const xs = [...sources, ...destinations].map(point => point.x)
      const junction = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (top + bottom) / 2 }
      for (const source of sources) addSegment(source, junction, top, junction.y)
      for (const destination of destinations) addSegment(junction, destination, junction.y, bottom)
    } else {
      for (const source of sources) {
        for (const destination of destinations) addSegment(source, destination, top, bottom)
      }
    }
  }

  if (!segments.length) {
    geometry.value = null
    return
  }

  const first = segments[0].from
  const last = segments.at(-1).to
  geometry.value = {
    width: bounds.width,
    height: bounds.height,
    segments,
    track: segments.filter(segment => !segment.dashed).map(segment => segment.path).join(' '),
    dashed: segments.filter(segment => segment.dashed),
    markers: [first, last],
    start: Math.min(...segments.map(segment => segment.from.y)),
    end: Math.max(...segments.map(segment => segment.to.y))
  }
  scheduleProgress()
}

function segmentProgress({ from, to }) {
  const { start, end } = geometry.value
  const y = start + progress.value * (end - start)
  return Math.max(0, Math.min(1, (y - from.y) / (to.y - from.y)))
}

function scheduleGeometry() {
  if (!geometryFrame) geometryFrame = requestAnimationFrame(calculateGeometry)
}

function updateProgress() {
  scrollFrame = 0
  if (!props.container || motion.matches) {
    progress.value = 1
    return
  }
  const rect = props.container.getBoundingClientRect()
  const distance = Math.max(1, rect.height - window.innerHeight * 0.55)
  const linear = Math.max(0, Math.min(1, (window.innerHeight - rect.top) / distance))
  progress.value = linear ** 1.35
}

function scheduleProgress() {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(updateProgress)
}

watch(() => [props.container, props.stops], scheduleGeometry, { flush: 'post' })

onMounted(() => {
  motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  resizeObserver = new ResizeObserver(scheduleGeometry)
  window.addEventListener('resize', scheduleGeometry)
  window.addEventListener('scroll', scheduleProgress, { passive: true })
  motion.addEventListener('change', scheduleProgress)
  scheduleGeometry()
})

onBeforeUnmount(() => {
  cancelAnimationFrame(geometryFrame)
  cancelAnimationFrame(scrollFrame)
  resizeObserver.disconnect()
  window.removeEventListener('resize', scheduleGeometry)
  window.removeEventListener('scroll', scheduleProgress)
  motion.removeEventListener('change', scheduleProgress)
})
</script>
