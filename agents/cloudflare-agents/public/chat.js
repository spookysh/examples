const el = (id) => document.getElementById(id)
const thread = sessionStorage.getItem("thread") || crypto.randomUUID()
sessionStorage.setItem("thread", thread)
let token = new URLSearchParams(location.hash.slice(1)).get("preview")
if (location.hash) history.replaceState(null, "", location.pathname)
let file
let busy = false

function select(next) {
  file = next
  el("selection").hidden = !file
  el("filename").textContent = file?.name ?? ""
  el("file").value = ""
}

function show(turns) {
  el("empty").hidden = Boolean(turns.length)
  el("turns").replaceChildren()
  for (const { question, answer, trace } of turns) {
    const user = document.createElement("div")
    user.className = "user"
    user.textContent = question
    const result = document.createElement("div")
    const name = document.createElement("b")
    name.textContent = "Briefing agent"
    result.append(name, answer)
    if (trace) {
      const label = document.createElement("small")
      label.textContent = trace.pipeline.join(" → ")
      result.append(label)
    }
    el("turns").append(user, result)
  }
  const last = turns.findLast((t) => t.trace)?.trace
  el("route").textContent = last ? "Last file processed" : "File type and question determine which tools run."
  el("path").replaceChildren(
    ...(last?.pipeline ?? []).map((label) => {
      const node = document.createElement("span")
      node.textContent = label
      return node
    }),
  )
  el("messages").scrollTop = el("messages").scrollHeight
}

async function request(method) {
  if (busy) return
  busy = true
  el("error").hidden = true
  el("thinking").hidden = method !== "POST"
  document.querySelectorAll("button,textarea").forEach((node) => (node.disabled = true))
  try {
    const headers = { Authorization: "Bearer " + token, "X-Thread-Id": thread }
    if (method === "POST") {
      headers["X-Question"] = encodeURIComponent(el("question").value)
      if (file) headers["X-File-Format"] = file.name.split(".").pop().toLowerCase()
    }
    const response = await fetch("/api/chat", { method, headers, body: method === "POST" ? file : undefined })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error)
    if (method === "GET") {
      el("login").hidden = true
      el("token").value = ""
      el("workspace").hidden = false
      el("mode").textContent = data.demo ? "Local preview" : "Cloudflare Agents SDK"
      el("preview").hidden = el("sample").hidden = !data.demo
    }
    select(undefined)
    el("question").value = ""
    show(data.turns)
  } catch (error) {
    if (method === "GET") el("login").hidden = false
    el("error").textContent = error.message
    el("error").hidden = false
  } finally {
    el("thinking").hidden = true
    document.querySelectorAll("button,textarea").forEach((node) => (node.disabled = false))
    busy = false
  }
}

el("login").onsubmit = (e) => {
  e.preventDefault()
  token = el("token").value.trim()
  request("GET")
}
el("composer").onsubmit = (e) => {
  e.preventDefault()
  request("POST")
}
el("question").onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    el("composer").requestSubmit()
  }
}
el("attach").onclick = () => el("file").click()
el("file").onchange = () => select(el("file").files[0])
el("remove").onclick = () => select(undefined)
el("reset").onclick = () => request("DELETE")
el("sample").onclick = () => {
  select(
    new File(["{\\rtf1 Production 5xx Incident Report - 12,371 5xx Errors Matched.}"], "incident.rtf", {
      type: "application/rtf",
    }),
  )
  el("question").value = "How many server errors are in this report?"
  el("composer").requestSubmit()
}
if (token) request("GET")
else el("login").hidden = false
