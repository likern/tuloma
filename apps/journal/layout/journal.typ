#import "site.typ": tag, origin, site-page
#import "components.typ": widget
#import "angle.typ": print-panel

#let accent = rgb("#a3472b")
#let muted = rgb("#5e5a54")
#let line-color = rgb("#cfc8bd")

#let permalink(id, body, name, class: "permalink") = tag("a",
  href: "#" + id, class: class, title: "Постоянная ссылка на " + name,
  aria-label: "Постоянная ссылка на " + name, body,
)
#let incoming(id) = tag("span", data-backlinks: id)
#let heading-id(it) = {
  if it.has("label") { return str(it.label) }
  let position = query(selector(heading).before(it.location(), inclusive: true)).len()
  "section-" + str(position)
}

#let article-web(title, description, slug, series-line, body) = {
  let los = slug == "los"
  let toc = context {
    let nav = json("navigation.json").at(slug, default: none)
    if nav == none {
      for h in query(heading.where(level: 1)) { tag("a", href: "#" + heading-id(h), h.body) }
    } else {
      for item in nav {
        let url = "#" + item.id
        if item.n != "" { tag("a", href: url, html.span(item.n) + [ ] + item.t) }
        else if los { tag("a", href: url, class: "rail-sub", item.t) }
        else { tag("a", href: url, item.t) }
      }
    }
  }
  let scripts = ("citations", "article-links") + (if los {("lesson", "main")} else if slug == "geometry-dot-product" {("dot-product",)} else if slug == "geometry-conics" {("conics",)} else if slug in ("geometry-orientation", "geometry-robust-predicates") {("orientation",)} else {()})
  site-page("article", slug, title, description, scripts: scripts, {
    html.article({
      html.header(id: "article-start", class: "article-header", {
        if slug == "geometry-dot-product" {
          tag("p", class: "eyebrow")[#tag("a", href: "./#foundations")[ГЕОМЕТРИЧЕСКИЕ ОСНОВЫ] · ВЫПУСК 01]
        } else {tag("p", class: "eyebrow", series-line)}
        html.h1(title)
        if los { tag("p", class: "byline")[РАЗБОР МОДЕЛИ · PYTHON / NUMPY] }
        tag("p", class: "lede", description)
        html.div(class: "article-link-help", permalink("article-start", [Ссылка на статью], "статью")
          + html.span[Номер формулы и знак ¶ ведут к точному месту в тексте.])
        tag("nav", class: "article-downloads", aria-label: "Форматы статьи",
          tag("a", href: "pdf/" + slug + ".pdf", type: "application/pdf")[Открыть PDF] +
          tag("a", href: "sources/" + slug + ".typ", download: slug + ".typ")[Скачать исходник Typst])
        incoming("article-start")
      })
      html.div(class: "reading-grid", {
        tag("aside", class: "rail", aria-label: "Оглавление", html.details(open: true,
          html.summary[В ЭТОЙ СТАТЬЕ] + tag("nav", toc)))
        html.div(class: "article-content", body)
      })
    })
    tag("p", id: "permalink-status", class: "permalink-status", role: "status", aria-live: "polite")
  })
}

#let article(title: "", description: "", slug: "", series: "Геометрия видимости", issue: "01", print-breaks: (), body) = {
  let series-line = upper(series) + " · " + (if slug == "los" {"СТАТЬЯ "} else {"ВЫПУСК "}) + issue
  set document(title: title, description: description, author: "Тулома")
  set text(lang: "ru")
  set math.equation(numbering: none)
  context if target() == "html" {
    show heading: it => context {
      let level = calc.min(6, it.level + 1)
      tag("h" + str(level), id: heading-id(it), it.body)
    }
    show math.equation.where(block: true): it => context {
      if it.has("label") {
        let id = str(it.label)
        html.div(id: id, class: "equation", html.div(class: "math-display", it)
          + permalink(id, counter(math.equation).display("(1)"), "формулу", class: "permalink eqno") + incoming(id))
      } else { html.div(class: "math-display", it) }
    }
    article-web(title, description, slug, series-line, body)
  } else {
    set page(paper: "a4", margin: (top: 22mm, bottom: 23mm, left: 25mm, right: 25mm),
      footer: context {
        set text(font: "PT Sans", size: 8pt, fill: muted)
        line(length: 100%, stroke: 0.5pt + line-color)
        v(4pt)
        [Тулома · #series #h(1fr) #counter(page).display()]
      })
    set text(font: ("PT Serif", "Libertinus Serif"), size: if slug == "los" {10.2pt} else {10.6pt}, fill: rgb("#24282a"))
    set par(justify: true, leading: 0.68em, spacing: 0.67em)
    show math.equation: set text(font: "Latin Modern Math")
    show strong: set text(font: "EB Garamond", weight: "bold")
    show emph: set text(font: "Libertinus Serif", style: "italic")
    show heading.where(level: 1): it => {
      if it.has("label") and print-breaks.contains(it.label) { pagebreak(weak: true) }
      it
    }
    show heading.where(level: 1): set text(font: "EB Garamond", size: 20pt, weight: "regular")
    show heading.where(level: 1): set block(above: 12pt, below: 6pt)
    show link: set text(fill: rgb("#84402f"))
    image("/assets/brand/tuloma-logo.svg", width: 33mm, alt: "Тулома")
    v(8pt)
    line(length: 100%, stroke: 0.65pt + line-color)
    v(9pt)
    text(font: "PT Sans", size: 9pt, fill: accent, tracking: 0.065em)[#series-line]
    v(5pt)
    block({
      set par(justify: false, leading: 0.35em)
      text(font: "EB Garamond", size: 27pt, hyphenate: false, title)
    })
    v(4pt)
    block(text(size: 11.3pt, fill: muted, description))
    v(8pt)
    body
  }
}

#let numbered(body) = { set math.equation(numbering: "(1)"); body }
#let series(id) = id.split("-").first()
#let anchor(id) = [#metadata(id)#label(id)]
#let xref(dest, body) = context {
  let id = str(dest)
  let kind = series(id)
  let c = if kind == "eq" { counter(math.equation) } else { counter(kind) }
  let n = str(c.at(dest).first())
  let name = body + [ ] + (if kind == "eq" { "(" + n + ")" } else { n })
  if target() == "html" { tag("a", href: "#" + id, class: "xref", name) } else { link(dest, name) }
}
#let reading(url, body) = context {
  if target() == "html" { tag("a", class: "reading-link", href: url, body) }
  else { link(origin + "/" + url, body) }
}
#let kicker(body) = context {
  if target() == "html" { html.div(class: "section-kicker", html.p(body)) }
}
#let passage(id, name, body) = context {
  if target() == "html" {
    tag("div", id: id, data-source-label: name,
      class: if id == "p-reading-route" {"reading-route passage"} else {"passage"},
      html.p(body + [ ] + permalink(id, [¶], "абзац «" + name + "»", class: "permalink para-link")) + incoming(id))
  } else { anchor(id); par(body) }
}
#let marginal(id, note, body) = context {
  let n = id.split("-").last()
  if target() == "html" {
    html.div(class: "annotated",
      html.p(body + html.sup(tag("a", id: "note-ref-" + n, href: "#" + id, role: "doc-noteref", n))) +
      tag("aside", class: "sidenote", id: id, role: "doc-footnote",
        html.span(n) + [ ] + note + [ ] + tag("a", href: "#note-ref-" + n, aria-label: "Вернуться к сноске " + n)[←]))
  } else { body + footnote(note) }
}
#let plate(path, text-alt, width: 100%) = image("/assets/" + path, width: width, alt: text-alt)
#let small(body) = text(font: "PT Sans", size: 8.5pt, fill: muted, body)
#let open-lab(body) = context {
  if target() == "html" { tag("p", class: "experiment-forward", tag("a", class: "text-arrow", id: "open-lab", href: "laboratory.html", body)) }
  else { small(link(origin + "/laboratory.html", body)) }
}
#let experiment() = context {
  if target() == "html" { widget("experiment") } else {
    block(breakable: false, width: 100%, {
      plate("cover-profile.svg", "Профиль рельефа: вершина 12 м при x = 40 м, луч 6 м.")
      small[Базовый сценарий. Наблюдатель и цель на поверхности, $x_A=0$ м, $x_B=80$ м. Вершина возвышается над лучом на 6 м.]
    })
  }
}
#let sampling-controls() = context { if target() == "html" {widget("sampling")} }
#let python-lab() = context {
  if target() == "html" {widget("python")} else {
    block(breakable: false, width: 100%, stroke: (left: 1.5pt + accent), inset: 8pt,
      text(size: 8.8pt, raw(read("/assets/experiment.py").trim(at: end), lang: "python", block: true)))
    small(link(origin + "/los.html#python")[Открыть редактор Python] + [ · ] + link(origin + "/assets/los.py")[Скачать полный los.py])
  }
}
#let body-table(columns, cells) = {
  table(columns: columns, inset: (x: 5pt, y: 3.5pt), stroke: (x: none, y: 0.4pt + line-color),
    fill: (_, y) => if y == 0 {rgb("#eeeae2")}, align: left + horizon,
    table.header(..cells.slice(0, columns).map(c => strong(c))), ..cells.slice(columns))
}
#let values(id, name) = context { strong[#name #counter(series(id)).display().] }
#let tabulate(id, caption, columns, ..args) = {
  let cells = args.pos()
  counter(series(id)).step()
  anchor(id)
  context if target() == "html" {
    let rows = cells.chunks(columns)
    let name = id + "-caption"
    let row(r, header: false) = html.tr(r.map(c => if header {html.th(scope: "col", c)} else {html.td(c)}).join())
    html.div(class: "numbered-table", id: id,
      html.div(class: "object-caption", id: name, values(id, "Таблица") + [ ] + caption) +
      tag("table", class: "caption-top", aria-labelledby: name,
        (if id in ("table-symbols", "table-cost") {html.colgroup(range(columns).map(_ => html.elem("col", attrs: (style: "width: " + (if columns == 2 {"50%"} else {"33%"}) ,))).join())} else {[]}) +
        html.thead(row(rows.first(), header: true)) + html.tbody(rows.slice(1).map(row).join())))
  } else {
    block(breakable: false, width: 100%, {
      small(values(id, "Таблица") + [ ] + caption)
      v(3pt)
      text(size: 9pt, body-table(columns, cells))
    })
  }
}
#let worked = json("/assets/lesson-data.json").worked
#let inspector-print() = {
  grid(columns: (1fr, 1fr), gutter: 8pt, align: horizon,
    plate("cover-profile.svg", "Поверхность и луч"), plate("figures/profile-difference.svg", "Разность высот по узлам"))
  let cells = ([Узел $x_i$, м], [$z_i$, м], [$t_i$], [Луч, м], [$d_i$, м])
  for r in worked.result.diagnostics.nodes {
    for k in ("x", "z", "t", "line_z", "gap") { let value = str(r.at(k)).replace(regex("\.0$"), "").replace(".", ","); cells.push(if r.x == worked.result.x_peak {text(weight: "bold", fill: accent, value)} else {value}) }
  }
  text(size: 8.2pt, body-table(5, cells))
}
#let illustration(id, kind, caption) = {
  counter(series(id)).step()
  anchor(id)
  context if target() == "html" {
    tag("div", id: id, class: "numbered-figure", role: "figure", aria-labelledby: id + "-caption",
      widget(kind) + html.div(class: "object-caption", id: id + "-caption", values(id, "Рисунок") + [ ] + caption))
  } else {
    block(breakable: false, width: 100%, {
      if kind == "intersections" {
        grid(columns: (1fr, 1fr), gutter: 8pt, plate("figures/hill.svg", "Горка"), plate("figures/valley.svg", "Впадина"))
      } else if kind == "inspector" { inspector-print() } else {
        let file = if kind == "lerp" {"interpolation"} else {"linear-difference"}
        align(center, plate("figures/" + file + ".svg", if kind == "lerp" {"Точка на отрезке"} else {"Линейная разность"}, width: 54%))
      }
      small(values(id, "Рисунок") + [ ] + caption)
    })
  }
}
#let algorithm(id, caption, ..statements) = {
  counter(series(id)).step()
  anchor(id)
  let rows = statements.pos()
  context {
    let n = counter(series(id)).display()
    if target() == "html" {
      let line-body(i, pair) = {
        let depth = pair.first()
        let last-depth = rows.at(i + 1, default: (0,)).first()
        let guides = range(1, depth+1).map(l => tag("span", class: "algorithm-guide" + (if l > last-depth {" algorithm-guide-end"} else {""}), style: "--level: " + str(l), aria-hidden: "true")).join()
        let line-id = id + "-L" + str(i+1)
        html.div(class: "algorithm-line", id: line-id,
          tag("a", class: "algorithm-line-number", href: "#" + line-id, aria-label: "Строка " + str(i+1), str(i+1)) +
          tag("div", class: "algorithm-statement", style: "--depth: " + str(depth), guides + html.span(pair.last())))
      }
      tag("div", class: "algorithm", id: id, role: "figure", aria-labelledby: id + "-caption",
        html.div(class: "algorithm-caption", id: id + "-caption", [*Алгоритм #n* · #caption ] + tag("a", href: "#" + id, class: "algorithm-permalink", aria-label: "Ссылка на алгоритм")[§]) +
        html.div(class: "algorithm-lines", rows.enumerate().map(v => line-body(..v)).join()))
    } else {
      block(width: 100%, breakable: false, {
        set par(justify: false, leading: 0.3em)
        small[*Алгоритм #n* · #caption]
        v(4pt)
        line(length: 100%, stroke: 0.5pt + line-color)
        let cells = ()
        for (i,row) in rows.enumerate() {
          cells.push(small(str(i + 1)))
          cells.push(pad(left: row.first() * 1em, text(size: 9pt, row.last())))
        }
        grid(columns: (1.8em, 1fr), row-gutter: 2.5pt, ..cells)
        line(length: 100%, stroke: 0.5pt + line-color)
      })
    }
  }
}
#let bib-download() = context {
  if target() == "html" { tag("a", class: "bibliography-export", href: "assets/references/references.bib", download: "references.bib")[Скачать библиографию · BibTeX] }
}
#let print-source-links() = {
  v(5pt)
  small([Полные тексты: ] + link(origin + "/assets/papers/katz-saban-sharir-2024.pdf")[Katz, Saban, Sharir] + [ · ] + link(origin + "/assets/papers/ledoux-2026-visibility.pdf")[глава TU Delft] + [ · ] + link("https://www.research.ed.ac.uk/en/publications/improving-the-sampling-strategy-for-point-to-point-line-of-sight-/")[авторская версия Bartie и Mackaness])
}

#let sources(full-texts: false) = context {
  // Strip LaTeX link commands in BibTeX notes, retaining their human-readable labels.
  let bib = read("/assets/references/references.bib").replace(regex("\\\\href\\{[^}]+\\}"), "")
  let body = bibliography(bytes(bib), style: "/assets/references/tuloma-numeric.csl", title: none)
  if target() == "html" { html.div(id: "refs", class: "references", body) } else {
    set par(justify: false)
    text(size: 9pt, body)
    if full-texts { print-source-links() }
  }
}

#let solution(body) = context {
  if target() == "html" {
    html.details(class: "geometry-answer", html.summary[Показать решение] + body)
  } else {
    block(stroke: (left: 1.5pt + rgb("#2f5d8a")), inset: (x: 9pt, y: 5pt),
      fill: rgb("#f6f4f0"), [*Решение.* #body])
  }
}
#let rotation(caption) = context {
  if target() == "html" {
    html.div(id: "illustration-dot-angle", class: "numbered-figure",
      widget("angle") + html.div(class: "object-caption", id: "illustration-dot-angle-caption",
        [*Рисунок 1.* #caption]))
  } else {
    block(breakable: false, width: 100%, inset: (y: 6pt, x: 9pt), stroke: 0.5pt + line-color, {
      grid(columns: (1fr, 1fr), gutter: 14pt, print-panel(60), print-panel(120))
      v(4pt)
      text(font: "PT Sans", size: 8.5pt)[*Рисунок 1.* Длина синего вектора равна 4, длина вектора оси равна 1. Пунктир отмечает проекцию. При повороте с 60° до 120° она меняет знак.]
      linebreak()
      text(size: 8.5pt, fill: accent, link(origin + "/geometry-dot-product.html#experiment-angle")[Открыть интерактивный рисунок в журнале])
    })
  }
}
