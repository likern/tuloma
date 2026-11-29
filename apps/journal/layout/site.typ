#import "components.typ": tag
#let web-fonts = json("../assets/web-fonts/manifest.json")
#let origin = sys.inputs.at("site-origin", default: "https://tuloma-los-design.livelyfort.chatgpt.site")
#let logo(name, ..attrs) = tag("img", src: "assets/brand/" + name + ".svg", alt: "Тулома",
  width: "623", height: "164", ..attrs)

#let site-page(kind, slug, title, description, scripts: (), body) = {
  let page-title = title + (if kind == "home" {" · Геометрия, карты и алгоритмы"} else {" · Тулома"})
  let nav-link(url, text, active: false) = if active {
    tag("a", href: url, aria-current: "page", text)
  } else {tag("a", href: url, text)}

  tag("html", lang: "ru", data-page: kind,
    html.head({
      html.meta(charset: "utf-8")
      html.title(page-title)
      html.meta(name: "viewport", content: "width=device-width,initial-scale=1")
      html.meta(name: "description", content: description)
      html.meta(name: "theme-color", content: "#FAF7F2")
      for (key, value) in (
        ("site_name", "Тулома"), ("title", page-title), ("description", description),
        ("type", if kind == "article" {"article"} else {"website"}), ("locale", "ru_RU"),
        ("image", origin + "/assets/brand/tuloma-social.png"), ("image:width", "1200"),
        ("image:height", "630"), ("image:alt", "Тулома — авторский интерактивный журнал о математике геопространственных вычислений"),
      ) { tag("meta", property: "og:" + key, content: value) }
      html.link(rel: "canonical", href: origin + (if kind == "home" {"/"} else {"/" + slug + ".html"}))
      html.link(rel: "icon", type: "image/svg+xml", href: "assets/brand/favicon.svg")
      tag("link", rel: "icon", type: "image/x-icon", sizes: "16x16 32x32 48x48", href: "assets/brand/favicon.ico")
      tag("link", rel: "apple-touch-icon", sizes: "180x180", href: "assets/brand/apple-touch-icon.png")
      for font in web-fonts.preload {
        if font.role != "math" or kind != "home" {
          tag("link", rel: "preload", href: font.href, type: font.type,
            crossorigin: "anonymous", ..("as": "font",))
        }
      }
      html.link(rel: "stylesheet", href: web-fonts.css_href)
      html.link(rel: "stylesheet", href: "assets/style.css")
      if kind == "article" { html.link(rel: "stylesheet", href: "assets/typst.css") }
      for script in scripts { tag("script", type: "module", src: "assets/" + script + ".js", "") }
      if kind == "home" {
        html.script("if (['#model','#experiment','#python','#sources','#eq-line'].includes(location.hash)) location.replace('los.html'+location.search+location.hash);")
      }
    }) +
    html.body({
      tag("a", href: "#content", class: "skip")[К основному содержанию]
      html.header(class: "site-header site-wrap", {
        html.div(class: "brand-block", {
          tag("a", class: "brand", href: "./", aria-label: "Тулома — главная",
            logo("tuloma-logo", class: "brand-logo", fetchpriority: "high"))
          tag("p", class: "brand-description", html.span[Авторский интерактивный журнал]
            + html.span[о математике геопространственных вычислений])
        })
        tag("nav", class: "top-nav", aria-label: "Разделы журнала", {
          nav-link("./#articles", "Статьи", active: kind == "home")
          nav-link("laboratory.html", "Лаборатория", active: kind == "laboratory")
          nav-link("./#about", "О журнале")
        })
      })
      html.main(id: "content", class: "site-wrap", body)
      html.footer(class: "site-footer site-wrap", {
        html.div(class: "footer-identity", tag("a", href: "./", aria-label: "Тулома — главная",
          logo("tuloma-logo-ink", loading: "lazy")) + html.span[Авторский научно-познавательный журнал])
        tag("a", href: "#content")[Наверх ↑]
      })
    })
  )
}
