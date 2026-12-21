export type Sample = {
  x: number[]
  y: number
  weight?: number
}

export type RegressionTree = {
  kind: 'leaf'
  value: number
} | {
  kind: 'split'
  feature: number
  threshold: number
  left: RegressionTree
  right: RegressionTree
}

export type ClassificationTree = {
  kind: 'leaf'
  probabilities: number[]
} | {
  kind: 'split'
  feature: number
  threshold: number
  left: ClassificationTree
  right: ClassificationTree
}

export type TreeOptions = {
  maxDepth: number
  minLeaf: number
  lambda: number
  featureIndices?: number[]
}

function featureList(width: number, options: TreeOptions): number[] {
  if (options.featureIndices && options.featureIndices.length > 0) return options.featureIndices
  return Array.from({ length: width }, (_, index) => index)
}

function candidateThresholds(values: number[]): number[] {
  const unique = [...new Set(values)].sort((left, right) => left - right)
  const thresholds: number[] = []
  for (let index = 0; index < unique.length - 1; index += 1) {
    thresholds.push((unique[index] + unique[index + 1]) / 2)
  }
  return thresholds
}

function partition(rows: Sample[], feature: number, threshold: number): { left: Sample[]; right: Sample[] } {
  const left: Sample[] = []
  const right: Sample[] = []
  for (const row of rows) {
    if (row.x[feature] <= threshold) left.push(row)
    else right.push(row)
  }
  return { left, right }
}

function newtonLeaf(rows: Sample[], lambda: number): number {
  let gradient = 0
  let hessian = 0
  for (const row of rows) {
    const weight = row.weight ?? 1
    gradient += weight * row.y
    hessian += weight
  }
  return -gradient / (hessian + lambda)
}

function meanTarget(rows: Sample[]): number {
  if (rows.length === 0) return 0
  let total = 0
  let weight = 0
  for (const row of rows) {
    const scale = row.weight ?? 1
    total += scale * row.y
    weight += scale
  }
  return weight === 0 ? 0 : total / weight
}

function squaredLoss(rows: Sample[], prediction: number): number {
  let loss = 0
  for (const row of rows) loss += (row.weight ?? 1) * (row.y - prediction) ** 2
  return loss
}

export function fitRegressionTree(rows: Sample[], options: TreeOptions, depth = 0): RegressionTree {
  const leafValue = newtonLeaf(rows, options.lambda)
  if (depth >= options.maxDepth || rows.length < options.minLeaf * 2) {
    return { kind: 'leaf', value: leafValue }
  }
  const width = rows[0]?.x.length ?? 0
  let best: { feature: number; threshold: number; gain: number; left: Sample[]; right: Sample[] } | null = null
  const parent = squaredLoss(rows, meanTarget(rows))
  for (const feature of featureList(width, options)) {
    for (const threshold of candidateThresholds(rows.map((row) => row.x[feature] ?? 0))) {
      const split = partition(rows, feature, threshold)
      if (split.left.length < options.minLeaf || split.right.length < options.minLeaf) continue
      const gain = parent - squaredLoss(split.left, meanTarget(split.left)) - squaredLoss(split.right, meanTarget(split.right))
      if (!best || gain > best.gain + 1e-12) best = { feature, threshold, gain, ...split }
    }
  }
  if (!best || best.gain <= 1e-12) return { kind: 'leaf', value: leafValue }
  return {
    kind: 'split',
    feature: best.feature,
    threshold: best.threshold,
    left: fitRegressionTree(best.left, options, depth + 1),
    right: fitRegressionTree(best.right, options, depth + 1),
  }
}

export function predictRegressionTree(tree: RegressionTree, features: number[]): number {
  let node = tree
  while (node.kind === 'split') {
    node = (features[node.feature] ?? 0) <= node.threshold ? node.left : node.right
  }
  return node.value
}

function classCounts(rows: Sample[], classes: number): number[] {
  const counts = new Array<number>(classes).fill(0)
  for (const row of rows) counts[row.y] += row.weight ?? 1
  return counts
}

function gini(counts: number[]): number {
  const total = counts.reduce((sum, value) => sum + value, 0)
  if (total <= 0) return 0
  let impurity = 1
  for (const count of counts) impurity -= (count / total) ** 2
  return impurity
}

function leafProbabilities(rows: Sample[], classes: number): number[] {
  const counts = classCounts(rows, classes)
  const smoothed = counts.map((count) => count + 1)
  const total = smoothed.reduce((sum, value) => sum + value, 0)
  return smoothed.map((count) => count / total)
}

export function fitClassificationTree(rows: Sample[], classes: number, options: TreeOptions, depth = 0): ClassificationTree {
  if (depth >= options.maxDepth || rows.length < options.minLeaf * 2) {
    return { kind: 'leaf', probabilities: leafProbabilities(rows, classes) }
  }
  const width = rows[0]?.x.length ?? 0
  const parent = gini(classCounts(rows, classes))
  let best: { feature: number; threshold: number; gain: number; left: Sample[]; right: Sample[] } | null = null
  for (const feature of featureList(width, options)) {
    for (const threshold of candidateThresholds(rows.map((row) => row.x[feature] ?? 0))) {
      const split = partition(rows, feature, threshold)
      if (split.left.length < options.minLeaf || split.right.length < options.minLeaf) continue
      const leftWeight = split.left.length
      const rightWeight = split.right.length
      const gain =
        parent -
        (leftWeight / rows.length) * gini(classCounts(split.left, classes)) -
        (rightWeight / rows.length) * gini(classCounts(split.right, classes))
      if (!best || gain > best.gain + 1e-12) best = { feature, threshold, gain, ...split }
    }
  }
  if (!best || best.gain <= 1e-12) return { kind: 'leaf', probabilities: leafProbabilities(rows, classes) }
  return {
    kind: 'split',
    feature: best.feature,
    threshold: best.threshold,
    left: fitClassificationTree(best.left, classes, options, depth + 1),
    right: fitClassificationTree(best.right, classes, options, depth + 1),
  }
}

export function predictClassificationTree(tree: ClassificationTree, features: number[]): number[] {
  let node = tree
  while (node.kind === 'split') {
    node = (features[node.feature] ?? 0) <= node.threshold ? node.left : node.right
  }
  return node.probabilities
}
