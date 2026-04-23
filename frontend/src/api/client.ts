/** API客户端配置 */

const BASE_URL = '/api'

export async function fetchStream(
  url: string,
  data: object,
  onToken: (token: string) => void,
  onDone?: (result: { plan_id?: string; report_id?: string }) => void,
  onError?: (error: string) => void
): Promise<void> {
  const response = await fetch(`${BASE_URL}${url}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })

  if (!response.ok || !response.body) {
    onError?.(`请求失败: ${response.status}`)
    return
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''

    for (const line of lines) {
      if (line.startsWith('data: ')) {
        const payload = line.slice(6).trim()
        if (payload === '[DONE]') continue
        
        try {
          const parsed = JSON.parse(payload)
          if (parsed.error) {
            onError?.(parsed.error)
          } else if (parsed.done) {
            onDone?.(parsed)
          } else if (parsed.token) {
            onToken(parsed.token)
          }
        } catch { /* ignore */ }
      }
    }
  }
}

export async function apiGet<T>(url: string): Promise<T> {
  const res = await fetch(`${BASE_URL}${url}`)
  if (!res.ok) throw new Error(`API Error: ${res.status}`)
  return res.json()
}

export async function apiPost<T>(url: string, data?: object): Promise<T> {
  const res = await fetch(`${BASE_URL}${url}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: data ? JSON.stringify(data) : undefined,
  })
  if (!res.ok) throw new Error(`API Error: ${res.status}`)
  return res.json()
}
