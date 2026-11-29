"""Reproduce the orientation article's exact SVG illustrations without extra dependencies."""
from html import escape
from pathlib import Path

OUT = Path("assets/figures")
OUT.mkdir(parents=True, exist_ok=True)
INK, MUTED, BLUE, RED, GREEN = "#24282a", "#5e5a54", "#2f5d8a", "#a3472b", "#27644c"


def start(title, description):
    return [
        '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="480" viewBox="0 0 900 480" role="img">',
        f"<title>{escape(title)}</title><desc>{escape(description)}</desc>",
        '<defs><marker id="arrow-blue" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#2f5d8a"/></marker>',
        '<marker id="arrow-green" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#27644c"/></marker></defs>',
        '<rect width="900" height="480" fill="#faf7f2"/>',
    ]


def text(parts, x, y, value, size=18, color=INK, weight="normal", anchor="start"):
    parts.append(f'<text x="{x}" y="{y}" font-family="PT Sans, sans-serif" font-size="{size}" '
                 f'fill="{color}" font-weight="{weight}" text-anchor="{anchor}">{escape(value)}</text>')


def line(parts, x1, y1, x2, y2, color=MUTED, width=1.5, dashed=False, arrow=None):
    attributes = (' stroke-dasharray="6 5"' if dashed else "") + (f' marker-end="url(#arrow-{arrow})"' if arrow else "")
    parts.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{color}" stroke-width="{width}"{attributes}/>')


def point(parts, x, y, label, color=BLUE, dx=10, dy=-12):
    parts.append(f'<circle cx="{x}" cy="{y}" r="5.5" fill="{color}"/>')
    text(parts, x+dx, y+dy, label, color=color, weight="bold")


def save(name, parts):
    (OUT / f"orientation-{name}.svg").write_text("\n".join(parts + ["</svg>"]) + "\n", encoding="utf-8")


def geometry():
    p = start("Знак, нормаль и расстояние", "p=(1,1), q=(5,3), r=(2,5). Определитель14, площадь7. Оси в одном масштабе.")
    X, Y = lambda x: 95 + x*57, lambda y: 388-y*57
    p.append('<rect x="38" y="46" width="456" height="399" fill="#27644c" opacity=".06"/>')
    p.append(f'<path d="M38 {Y(0)}L494 {Y(4)}V445H38Z" fill="#a3472b" opacity=".08"/>')
    for k in range(-1, 8):
        if k <= 6:
            line(p, 38, Y(k), 494, Y(k), "#ddd8d0", 0.7)
        line(p, X(k), 46, X(k), 445, "#ddd8d0", 0.7)
    line(p, 38, Y(0), 505, Y(0), MUTED)
    line(p, X(0), 445, X(0), 35, MUTED)
    text(p, 512, Y(0)+6, "x")
    text(p, X(0)+10, 32, "y")
    for k in range(1, 7):
        text(p, X(k), Y(0)+22, str(k), 14, MUTED, anchor="middle")
        text(p, X(0)-14, Y(k)+5, str(k), 14, MUTED, anchor="end")
    line(p, 38, Y(0), 494, Y(4), MUTED, dashed=True)
    p.append(f'<path d="M{X(1)} {Y(1)}L{X(5)} {Y(3)}L{X(2)} {Y(5)}Z" fill="{GREEN}" opacity=".15"/>')
    line(p, X(1), Y(1), X(5), Y(3), BLUE, 3, arrow="blue")
    line(p, X(1), Y(1), X(2), Y(5), GREEN, 1.8)
    line(p, X(1), Y(1), X(0), Y(3), GREEN, 2, arrow="green")
    line(p, X(2), Y(5), X(3.4), Y(2.2), RED, 2, dashed=True)
    point(p, X(1), Y(1), "p", dy=24)
    point(p, X(5), Y(3), "q")
    point(p, X(2), Y(5), "r", GREEN)
    point(p, X(3.4), Y(2.2), "H", RED, dx=10, dy=20)
    text(p, X(0)-12, Y(3)-10, "n", 18, GREEN)
    text(p, X(2.9)+12, Y(3.7), "d", 19, RED)
    text(p, 545, 78, "СЛЕВА ОТ p → q", 19, GREEN, "bold")
    text(p, 545, 125, "p = (1, 1)", 21)
    text(p, 545, 158, "q = (5, 3)", 21)
    text(p, 545, 191, "r = (2, 5)", 21)
    line(p, 545, 217, 865, 217, "#cfc8bd", 1)
    text(p, 545, 255, "D = 4 · 4 − 2 · 1 = 14", 21)
    text(p, 545, 293, "Площадь треугольника: 7", 19)
    text(p, 545, 331, "d = 14 / √20 ≈ 3,13", 21, RED)
    text(p, 545, 381, "H — основание перпендикуляра.", 16, MUTED)
    text(p, 545, 409, "Обе оси имеют одинаковый масштаб.", 16, MUTED)
    save("geometry", p)


def numerics():
    p = start("Точный результат и округление", "При n=2 в степени27 точный определитель равен1. Наивная binary64 формула даёт0,1,1 для циклических перестановок.")
    text(p, 35, 45, "ОДНА ТРОЙКА · n = 2²⁷", 18, MUTED)
    text(p, 35, 86, "p = (0, 0)     q = (n, n − 1)     r = (n + 1, n)", 25)
    p.append('<rect x="35" y="115" width="397" height="130" rx="6" fill="#27644c" opacity=".08"/>')
    p.append('<rect x="453" y="115" width="412" height="130" rx="6" fill="#a3472b" opacity=".08"/>')
    text(p, 57, 151, "ТОЧНЫЕ ВЫЧИСЛЕНИЯ", 17, GREEN, "bold")
    text(p, 57, 190, "n² − (n² − 1) = 1", 26, GREEN)
    text(p, 57, 224, "Ориентация против часовой стрелки", 17, GREEN)
    text(p, 475, 151, "НАИВНЫЙ binary64", 17, RED, "bold")
    text(p, 475, 190, "2⁵⁴ − 2⁵⁴ = 0", 26, RED)
    text(p, 475, 224, "Оба произведения округлены до 2⁵⁴", 17, RED)
    text(p, 50, 290, "Циклическая перестановка", 18, MUTED)
    text(p, 485, 290, "Точно", 18, MUTED)
    text(p, 675, 290, "Наивно", 18, MUTED)
    for i, (label, value) in enumerate([("D(p, q, r)", "0"), ("D(q, r, p)", "1"), ("D(r, p, q)", "1")]):
        y = 328 + 36*i
        line(p, 35, y-24, 865, y-24, "#d6d0c6", 0.8)
        text(p, 50, y, label, 21)
        text(p, 505, y, "1", 21, GREEN)
        text(p, 700, y, value, 21, RED if value=="0" else GREEN)
    text(p, 35, 453, "Все входные координаты точно представимы. Ошибка возникает при вычислении произведений.", 17, MUTED)
    save("numerics", p)


def los():
    p = start("Вершина над линией визирования", "A=(0,2), B=(80,10), R=(40,12). Высота LOS при40 равна6, превышение6, определитель480.")
    X, Y = lambda s: 60+s*8, lambda h: 375-h*20
    ground = [(0,0), (20,3), (40,12), (55,3), (80,0), (95,8)]
    path = " ".join(("M" if i==0 else "L")+str(X(s))+" "+str(Y(h)) for i,(s,h) in enumerate(ground))
    p.append(f'<path d="{path}L{X(95)} 375H60Z" fill="#ded6c6" opacity=".65"/>')
    p.append(f'<path d="{path}" fill="none" stroke="#5e5a54" stroke-width="2.5"/>')
    for h in [0,3,6,9,12,15]:
        line(p, 60, Y(h), 820, Y(h), "#d6d0c6", .7)
        text(p, 43, Y(h)+5, str(h), 14, MUTED, anchor="end")
    line(p, 60, 375, 840, 375)
    line(p, 60, 375, 60, 55)
    line(p, X(0), Y(2), X(80), Y(10), BLUE, 3, arrow="blue")
    line(p, X(80), Y(10), X(95), Y(11.5), BLUE, 1.5, dashed=True)
    line(p, X(80), 375, X(80), 75, RED, 1, dashed=True)
    line(p, X(40), Y(6), X(40), Y(12), RED, 3)
    point(p, X(0), Y(2), "A", BLUE, 10, -12)
    point(p, X(80), Y(10), "B", BLUE, 10, -12)
    point(p, X(40), Y(12), "R", RED)
    point(p, X(40), Y(6), "Q", BLUE, 12, 22)
    text(p, X(40)+15, Y(9), "+6 м", 22, RED, "bold")
    for s in [0,20,40,60,80]:
        text(p, X(s), 399, str(s), 15, MUTED, anchor="middle")
    text(p, 847, 385, "s, м", 16)
    text(p, 31, 42, "h, м", 16)
    text(p, 86, 39, "D = 80 · (12 − 6) = 480 м² > 0", 23, RED, "bold")
    text(p, 60, 436, "Проверяем только интервал A–B. Рельеф за целью в эту проверку не входит.", 18)
    text(p, 60, 465, "Вертикальный масштаб увеличен; расстояния вычисляются в исходных метрических координатах.", 16, MUTED)
    save("los", p)


if __name__ == "__main__":
    geometry()
    numerics()
    los()
