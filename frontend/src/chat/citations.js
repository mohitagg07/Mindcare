// Only the two known, versioned GitHub PDFs may become external links.
// A stored message or model output must never be allowed to supply a URL.
const documents = {
  relaxation: { version: '0e2af041b3f0', file: 'anxiety_tips.pdf', pages: 15 },
  study: { version: '853972453920', file: 'study_focus.pdf', pages: 8 },
}
const root = 'https://github.com/mohitagg07/Mindcare/blob/c50d880bc046458faf993173f65935d10eb970fa/backend/documents/'

export function messageCitations(message) {
  const items = message.citations ?? message.metadata?.citations
  if (message.role !== 'assistant' || !Array.isArray(items)) return []
  const seen = new Set()
  return items.slice(0, 4).flatMap(item => {
    const doc = documents[item?.source]
    if (!doc || !doc.file || doc.version !== item.version ||
        !Number.isInteger(item.page) || item.page < 1 || item.page > doc.pages ||
        !/^S[1-4]$/.test(item.label) || seen.has(item.label) ||
        !message.content?.includes('[' + item.label + ']') ||
        ![item.title, item.topic, item.summary].every(v => typeof v === 'string' && v.trim())) return []
    seen.add(item.label)
    return [{ ...item, url: root + doc.file + '#page=' + item.page }]
  })
}
