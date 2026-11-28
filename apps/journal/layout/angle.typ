// The browser and print share the same geometric model: |b| = 4.
#let ink = rgb("#22262b")
#let blue = rgb("#2f5d8a")
#let rust = rgb("#a3472b")

#let print-panel(angle) = {
  let theta = angle * 1deg
  let proj = 4 * calc.cos(theta)
  let dx = str(66 + 13 * proj)
  let dy = str(68 - 52 * calc.sin(theta))
  // y is downwards in SVG. At 60 and 120 degrees the drop ends at +2 and -2.
  let graphic = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 132 78'>
    <defs><marker id='tip' viewBox='0 0 8 8' refX='7' refY='4' markerWidth='4' markerHeight='4' orient='auto'><path d='M0 0L8 4L0 8Z' fill='#2f5d8a'/></marker></defs>
    <path d='M6 68H126 M66 74V7' stroke='#b4ada2' stroke-width='1' fill='none'/>
    <path d='M66 68H79' stroke='#22262b' stroke-width='2'/><path d='M80 68l-4 -2v4z' fill='#22262b'/>
    <path d='M66 68L" + dx + " " + dy + "' stroke='#2f5d8a' fill='none' stroke-width='2.2' marker-end='url(#tip)'/>
    <path d='M" + dx + " " + dy + "V68' stroke='#a3472b' stroke-width='1.2' stroke-dasharray='3 2'/>
    <path d='M66 73H" + dx + "' stroke='#a3472b' stroke-width='1.7'/>
    <circle cx='66' cy='68' r='1.8' fill='#22262b'/></svg>"
  let rounded = calc.round(proj, digits: 2)
  let sign = if rounded > 0 { "+" } else if rounded < 0 { "−" } else { "" }
  let value = sign + str(calc.abs(rounded)).replace(regex("\\.0$"), "").replace(".", ",")
  align(center)[
    #text(font: "PT Sans", size: 9pt)[#angle°]
    #image(bytes(graphic), format: "svg", width: 100%, alt: "Наклон вектора " + str(angle) + "°. Проекция " + value + ".")
    #text(font:"PT Sans", size:8.8pt)[Проекция #value]
  ]
}
