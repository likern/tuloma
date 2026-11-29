#import "site.typ": tag, origin

#let experiment(kind, caption) = context {
  let components = (
    geometry: "tuloma-orientation-lab",
    numerics: "tuloma-numerics-lab",
    los: "tuloma-los-orientation",
  )
  let names = (
    geometry: "Ориентация, нормаль и расстояние",
    numerics: "Численный микроскоп",
    los: "Вершина относительно линии визирования",
  )
  let article = if kind == "numerics" {"geometry-robust-predicates"} else {"geometry-orientation"}
  let id = "orientation-" + kind + "-experiment"
  let image-path = "assets/figures/orientation-" + kind + ".svg"
  if target() == "html" {
    html.figure(id: id, class: "orientation-experiment", {
      tag(components.at(kind),
        tag("img", src: image-path, alt: names.at(kind), width: "900", height: "480") +
        html.p[Для интерактивного опыта нужен JavaScript. Статическая схема и объяснение доступны без него.])
      html.figcaption(caption)
    })
  } else {
    block(breakable: false, width: 100%, inset: (y: 6pt), {
      image("/" + image-path, width: 100%, alt: names.at(kind))
      v(3pt)
      text(font: "PT Sans", size: 8.5pt, caption)
      linebreak()
      text(font: "PT Sans", size: 8.5pt, fill: rgb("#84402f"),
        link(origin + "/" + article + ".html#" + id)[Открыть интерактивный опыт])
    })
  }
}
