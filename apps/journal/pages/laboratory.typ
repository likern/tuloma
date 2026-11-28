#import "/layout/site.typ": tag, site-page
#import "/layout/components.typ": widget
#let title = "Линия визирования"
#let description = "Изменяйте положения наблюдателя и цели, высоты вершин и шаг выборки."
#site-page("laboratory", "laboratory", title, description, scripts: ("main",), {
  html.header(class: "laboratory-header", html.div(
    tag("p", class: "eyebrow")[ЛАБОРАТОРИЯ · ЭКСПЕРИМЕНТ 01] + html.h1(title) + tag("p", class: "lede", description)) +
    tag("a", id: "back-article", class: "text-arrow", href: "los.html#experiment")[← К статье])
  widget("experiment")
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
