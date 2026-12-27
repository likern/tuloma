#import "/layout/site.typ": tag, site-page
#import "/layout/components.typ": widget
#import "/layout/orientation.typ": experiment
#import "/layout/conics.typ": conic-lab
#let title = "Линия визирования"
#let description = "Изменяйте положения наблюдателя и цели, высоты вершин и шаг выборки."
#site-page("laboratory", "laboratory", title, description, scripts: ("main", "orientation", "conics"), {
  html.header(class: "laboratory-header", html.div(
    tag("p", class: "eyebrow")[ЛАБОРАТОРИЯ · ЭКСПЕРИМЕНТ 01] + html.h1(title) + tag("p", class: "lede", description)) +
    tag("a", id: "back-article", class: "text-arrow", href: "los.html#experiment")[← К статье])
  widget("experiment")
  html.section(class: "orientation-laboratory", {
    html.h2(id: "orientation-labs")[Геометрические основы: ориентация]
    html.p[Три самостоятельных опыта используют одно вычислительное ядро Rust/WASM. Математическая модель хранит ось y вверх.]
    html.h3[Сторона, площадь и расстояние]
    experiment("geometry")[Измените направление прямой или растяните её направляющий вектор. Сравните знак, площадь и расстояние.]
    html.h3[Численный микроскоп]
    experiment("numerics")[Сопоставьте обычную арифметику, точное значение для сохранённых координат и путь робастного вычисления.]
    html.h3[Вершина относительно LOS]
    experiment("los")[Перемещайте вершину и границу проверяемого интервала. Касание и неизвестный участок имеют отдельный смысл.]
    html.p[tag("a", href: "geometry-orientation.html")[Читать об ориентации] + [ · ] + tag("a", href: "geometry-robust-predicates.html")[Читать о численной надёжности]]
  })
  html.section(class: "orientation-laboratory", {
    html.h2(id: "conics")[Рациональные точки коник]
    html.p[Поверните прямую через известную точку. Сравните, что происходит при одном и том же наклоне на разных кривых.]
    conic-lab()
    html.p(tag("a", href: "geometry-conics.html")[Читать статью о параметризации коник])
  })
  html.div(class: "laboratory-notes", {
    html.h2(id: "границы-модели")[Границы модели]
    html.div(class: "model-grid", {
      html.div(html.h3(id: "плоский-профиль")[01 · Плоский профиль] + html.p[Координаты заданы в одном вертикальном сечении. Кривизна Земли и рефракция в этом опыте не моделируются.])
      html.div(html.h3(id: "линейная-интерполяция")[02 · Линейная интерполяция] + html.p[Между узлами высота меняется линейно. Изменение вершины меняет два соседних звена профиля.])
      html.div(html.h3(id: "равномерная-выборка")[03 · Равномерная выборка] + html.p[Отсчёты откладываются от наблюдателя. Если между соседними отсчётами есть вершина, проверка может пропустить её.])
    })
    html.h2(id: "python")[Повторить расчёт в Python]
    html.p[Перенесите параметры графика в редактор, чтобы получить те же координаты, высоты и шаг выборки.]
    widget("python")
  })
})
