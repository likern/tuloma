-- Number article equations, figures and tables and resolve grammatical links.
-- Uses native Pandoc nodes so MathML and the standalone Pandoc build agree.
local function permalink(id, text, subject, class)
  local title = "Постоянная ссылка на " .. subject
  return pandoc.Link({pandoc.Str(text)}, "#" .. id, title,
    pandoc.Attr("", {"permalink", class}, {["aria-label"] = title}))
end

-- Named passages and equations are destinations and may cite other articles.
-- The build resolves backlinks after all pages have acquired their final names.
local function reading_target(div, label)
  local id = div.identifier
  if not id:match("^[a-z][a-z0-9-]*$") then
    error("Для постоянной ссылки нужен явный идентификатор: " .. id)
  end
  div.attributes["label"] = nil
  div = div:walk({Link = function(link)
    if link.classes:includes("reading-link") then
      link.attributes["data-source-id"] = id
      link.attributes["data-source-label"] = label
      return link
    end
  end})
  div.content:insert(pandoc.RawBlock("html", "<!--reading-backlinks:" .. id .. "-->"))
  return div
end

function Pandoc(doc)
  local references = {}
  local counts = {equation=0, figure=0, table=0}
  doc = doc:walk({Para = function(para)
    if #para.content == 1 and para.content[1].tag == "Math"
       and para.content[1].mathtype == "DisplayMath" then
      return pandoc.Div({para}, pandoc.Attr("", {"math-display"}))
    end
  end, Div = function(div)
    if div.classes:includes("algorithm") then
      references[div.identifier] = {number=div.attributes["data-algorithm-number"], kind="algorithm"}
      return div
    end
    if div.classes:includes("passage") then
      local label = div.attributes["label"]
      if not label or #div.content ~= 1 or div.content[1].tag ~= "Para" then
        error("Именованному абзацу нужны один абзац текста и подпись label: " .. div.identifier)
      end
      local content = div.content[1].content
      content:insert(pandoc.Space())
      content:insert(permalink(div.identifier, "¶", "абзац «" .. label .. "»", "para-link"))
      return reading_target(div, label)
    end
    local kind
    if div.classes:includes("equation") then kind="equation"
    elseif div.classes:includes("numbered-figure") then kind="figure"
    elseif div.classes:includes("numbered-table") then kind="table" end
    if not kind then return nil end
    if div.identifier == "" then error("Нумерованный объект требует идентификатора.") end
    counts[kind] = counts[kind] + 1
    local number = counts[kind]
    references[div.identifier] = {number=number, kind=kind}
    if kind == "equation" then
      local label = div.attributes["label"] or ("Формула (" .. number .. ")")
      div.content:insert(pandoc.Plain({permalink(div.identifier, "(" .. number .. ")", "формулу (" .. number .. ")", "eqno")}))
      return reading_target(div, label)
    else
      local prefix = kind == "figure" and "Рисунок " or "Таблица "
      local caption = pandoc.List({pandoc.Strong({pandoc.Str(prefix..number..".")}),pandoc.Space()})
      local text = pandoc.read(div.attributes.caption or "", "markdown").blocks[1]
      if text and text.content then caption:extend(text.content) end
      local captionBlock = pandoc.Div({pandoc.Plain(caption)}, pandoc.Attr(div.identifier.."-caption", {"object-caption"}))
      if kind == "figure" then div.content:insert(captionBlock)
      else div.content:insert(1, captionBlock) end
      div.attributes["aria-labelledby"] = div.identifier.."-caption"
      if kind == "figure" then div.attributes.role = "figure" end
      div.attributes.caption = nil
    end
    return div
  end})
  return doc:walk({Link = function(link)
    if not link.classes:includes("xref") then return nil end
    local target = references[link.target:sub(2)]
    if not target then error("Не найдена перекрёстная ссылка: "..link.target) end
    link.content:insert(pandoc.Space())
    link.content:insert(pandoc.Str(target.kind == "equation" and "("..target.number..")" or tostring(target.number)))
    return link
  end})
end
