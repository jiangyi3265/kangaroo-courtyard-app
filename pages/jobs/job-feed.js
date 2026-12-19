// 两组分开排版，避免较短的一列提前插入满员卡片，盖过另一列仍可报名的岗位。
export function jobFeedGroups(jobs, type, tileHeight) {
  if (!jobs.length) return []
  if (type === 'online') return [{ key: 'online', cols: [jobs] }]
  // 换工按原顺序逐行排列，交给双列网格按内容撑开行高，不按标签数猜高度。
  if (type === 'volunteer') {
    const normal = [], full = []
    for (const job of jobs) (job.full ? full : normal).push(job)
    return [{ key: 'normal', cols: [normal] }, { key: 'full', cols: [full] }]
      .filter(group => group.cols[0].length)
  }
  const cols = [[], []]
  const heights = [0, 0]
  for (const job of jobs) {
    const side = heights[1] < heights[0] ? 1 : 0
    cols[side].push(job)
    heights[side] += tileHeight(job)
  }
  return [{ key: 'normal', cols }]
}
