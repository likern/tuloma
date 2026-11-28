#let tag(name, ..args) = html.elem(name, attrs: args.named(), ..args.pos())

#let xml-node(n) = {
  if type(n) == str {
    if n.trim() == "" and n.contains("\n") {return none}
    return n
  }
  if n.attrs.at("id", default: "") == "trace-rows" {
    let rows = json("/assets/lesson-data.json").worked.result.diagnostics.nodes
    let fmt(v) = str(v).replace(regex("\.0$"), "").replace(".", ",")
    return html.tbody(id: "trace-rows", rows.map(r => tag("tr", data-node: str(r.index),
      html.th(scope: "row", tag("button", type: "button", class: "node-choice", data-node-index: str(r.index), aria-pressed: "false", fmt(r.x))) +
      (r.z, r.t, r.line_z, r.gap).map(v => html.td(fmt(v))).join())).join())
  }
  if n.tag == "textarea" {return html.elem("textarea", attrs: n.attrs, read("/assets/experiment.py").trim(at: end))}
  if n.tag == "code" {return html.code(read("/assets/los.py"))}
  if n.children.len() == 0 {return html.elem(n.tag, attrs: n.attrs)}
  html.elem(n.tag, attrs: n.attrs, n.children.map(xml-node).join())
}
#let widget(kind) = xml("/components/" + kind + ".xml").first().children.map(xml-node).join()
