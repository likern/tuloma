#import "site.typ": tag, origin

#let conic-lab() = context {
  let path = "assets/figures/conics.svg"
  let alt = "Секущая y = (x + 1)/2 пересекает единичную окружность в точках P = (−1, 0) и R = (3/5, 4/5)."
  if target() == "html" {
    html.figure(class: "experiment-figure conics-figure", {
      tag("tuloma-conic-lab",
        tag("img", src: path, width: "810", height: "320", alt: alt) +
        html.p[Для изменения наклона включите JavaScript. #alt])
      html.figcaption[
        #tag("a", href: "assets/conics.py", download: "conics.py")[Скачать эталон Python]
        · #tag("a", href: "geometry-conics.html#conics-secant")[Вывод общей формулы]
      ]
    })
  } else {
    block(breakable: false, width: 100%, inset: (y: 4pt), {
      image("/" + path, width: 100%, alt: alt)
      v(3pt)
      text(font: "PT Sans", size: 9pt, fill: rgb("#84402f"),
        link(origin + "/laboratory.html#conics")[Открыть лабораторию секущих в «Туломе»])
    })
  }
}
