# AI Chat Streaming Demo 学习笔记

## Q1: 为什么 SSE 每条消息以 `\n\n` 结尾？

`server.js` 中每条消息的发送：

```js
const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`)
```

这不只是代码写法，而是 **SSE 协议规范**本身的要求。

### SSE 协议格式

```
data: {"type":"text_delta","text":"你"}\n
\n
data: {"type":"text_delta","text":"好"}\n
\n
```

- 每条消息必须以一个空行（`\n\n`）结尾，表示"这条消息结束了"
- 浏览器的 SSE 解析器靠 `\n\n` 判断消息边界

### 前端为什么要 `split('\n\n')`

网络传输时，多条 SSE 消息可能被合并在一个 chunk 里到达：

```
"data: {...}\n\ndata: {...}\n\ndata: {...}\n\n"
```

用 `\n\n` 分割就能拆出每条独立的消息。

**结论：`\n\n` 是 SSE 协议的消息分隔符，server.js 里的模板字符串只是在遵守这个协议。**

---

## Q2: 逐字返回的文字，div 中是如何实现换行的？

两个东西配合实现：

### 1. 模拟数据里的 `\n` 字符

`server.js` 里的 mock 文案是模板字符串，直接包含真实换行符，这些 `\n` 会被当成普通字符逐个通过 `text_delta` 事件发出去。

### 2. CSS `white-space: pre-wrap`

前端用 `textContent` 追加文字，默认情况下 div 里的 `\n` 不会渲染成换行，靠这条 CSS 让它生效：

```css
.text-block {
  white-space: pre-wrap; /* 保留空白符和换行符 */
}
```

- `pre` → 保留 `\n`，渲染成换行
- `wrap` → 超出容器宽度时自动折行

### 完整链路

```
mock 字符串里的 \n
  → 逐字发送时作为普通字符传给前端
  → textContent += "\n"
  → white-space: pre-wrap 把它渲染成视觉换行
```

---

## Q3: Fetch 和 XHR 是否支持流式读取？

**Fetch 支持，XHR 不支持流式读取。**

### Fetch

Fetch 原生支持，`response.body` 就是一个 `ReadableStream`：

```js
const response = await fetch('/api/chat', { method: 'POST' })
const reader = response.body.getReader() // 直接拿到流
```

### XHR

XHR 没有流式读取的概念，只能用 `onprogress` 事件模拟：

```js
let offset = 0
xhr.onprogress = () => {
  const newChunk = xhr.responseText.slice(offset)
  offset = xhr.responseText.length
  console.log('新增内容：', newChunk)
}
```

XHR 的问题：`responseText` 是字符串拼接而非真正的流，内存随响应增大，无法暂停/恢复。

| | Fetch | XHR |
|--|--|--|
| 流式读取 | 原生支持 `ReadableStream` | 不支持，只能用 `onprogress` 模拟 |
| 背压控制 | 支持 | 不支持 |
| 内存效率 | 高（逐块消费） | 低（全量累积） |
| 现代项目推荐 | ✅ | ❌ |

---

## Q4: `response.body` 已经是流，为什么还需要 `TextDecoderStream`？

`response.body` 是 `ReadableStream<Uint8Array>`，每次 `read()` 拿到的是**字节数组**：

```js
const { value } = await reader.read()
// value 是 Uint8Array: [100, 97, 116, 97, 58, ...]
```

`TextDecoderStream` 负责把字节流转换成字符串流：

```js
// 不用 TextDecoderStream，手动解码
const decoder = new TextDecoder()
const text = decoder.decode(value) // Uint8Array → string

// 用 TextDecoderStream，整条流自动解码
const reader = response.body
  .pipeThrough(new TextDecoderStream())
  .getReader()
const { value } = await reader.read() // 直接拿到 string
```

### 原因：HTTP 是字节协议

HTTP 传输层所有内容都是二进制，服务端写的 `res.write("data: {...}\n\n")` 在网络上也是字节。

- 处理**文本**（SSE、JSON）→ 需要 `TextDecoder` 解码
- 处理**二进制**（图片、文件）→ 直接用 `Uint8Array`，不需要解码

---

## Q5: 流中既有图片又有文案，如何处理？

实际上不会把图片二进制和文本混在同一个流里传，而是**分开处理**。

### 常见做法：图片用 URL，不传二进制

AI 生成图片的场景（比如 DALL-E），流里只传图片的 URL：

```js
// 服务端流里发的是 URL，不是图片本身
send({ type: 'image', url: 'https://cdn.example.com/img/xxx.png' })
send({ type: 'text_delta', text: '这是一张风景图' })
```

```js
// 前端按类型渲染
case 'image':
  const img = document.createElement('img')
  img.src = event.url  // 浏览器自己去请求图片
  aiMsg.appendChild(img)
  break
```

图片本身由浏览器单独发请求加载，和 SSE 流完全分离。

### 如果真的要传图片二进制

可以用 **Base64** 编码塞进 JSON：

```js
// 服务端
const base64 = fs.readFileSync('image.png').toString('base64')
send({ type: 'image', data: `data:image/png;base64,${base64}` })

// 前端
case 'image':
  const img = document.createElement('img')
  img.src = event.data  // data:image/png;base64,xxxx
  aiMsg.appendChild(img)
  break
```

**缺点**：Base64 比原始二进制大约大 33%，不适合大图。

### 总结

| 场景 | 做法 |
|--|--|
| AI 生成图片 | 流里传 URL，浏览器自己���求 |
| 小图/图标 | Base64 塞进 JSON |
| 大文件/视频 | 单独的下载接口，流里只传链接 |

**核心原则：SSE 流适合传轻量的控制信息和文本，大体积内容永远用 URL 引用。**

---

## Q6: AI 返回 markdown 格式文本，前端如何渲染？

前端拿到 markdown 字符串后，需要用**解析库**把它转成 HTML 再渲染。

### 核心库：marked.js

```js
import { marked } from 'marked'

const markdown = `# 标题\n\n这是**粗体**和\`代码\``
const html = marked.parse(markdown)
// → <h1>标题</h1><p>这是<strong>粗体</strong>和<code>代码</code></p>

div.innerHTML = html  // 用 innerHTML 而不是 textContent
```

### 流式场景的问题

逐字追加时，markdown 随时可能是**残缺的**：

```
收到 "**粗" → 还没闭合，直接 parse 会输出错误的 HTML
收到 "**粗体**" → 这时才完整
```

**解决方案：每次收到新字符，对完整 buffer 重新 parse**

```js
let fullText = ''

case 'text_delta':
  fullText += event.text
  // 不是���加 HTML，而是整体重新渲染
  textBlock.innerHTML = marked.parse(fullText)
  break
```

### 代码块语法高亮

markdown 里的代码块还需要额外的高亮库，比如 `highlight.js`：

```js
marked.setOptions({
  highlight: (code, lang) => hljs.highlight(code, { language: lang }).value
})
```

### 注意：innerHTML 有 XSS 风险

AI 返回的内容如果包含恶意 `<script>`，直接 `innerHTML` 会执行。需要用 `DOMPurify` 过滤：

```js
textBlock.innerHTML = DOMPurify.sanitize(marked.parse(fullText))
```

### 总结

```
流式收到字符
  → 累积到 buffer
  → marked.parse(buffer) 转成 HTML
  → DOMPurify.sanitize() 过滤 XSS
  → div.innerHTML = 结果
```
