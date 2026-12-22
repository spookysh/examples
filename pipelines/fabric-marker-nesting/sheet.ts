// The Typst source of the marker sheet. It reads the marker and the nest result as data files,
// applies each placement (rotate counterclockwise about the origin, then translate) and draws the
// pieces to scale on one A4 landscape page, with the roll's length running left to right.
export const markerSheet = `#let pattern = json("pattern.json")
#let layout = json("layout.json")
#let roll = layout.stripHeight
#let unit = calc.min(267mm / layout.stripLength, 150mm / roll)
#let turned(p, angle) = {
  if angle == 90 { (-p.at(1), p.at(0)) }
  else if angle == 180 { (-p.at(0), -p.at(1)) }
  else if angle == 270 { (p.at(1), -p.at(0)) }
  else { p }
}
#set page(width: 297mm, height: 210mm, margin: 15mm)
#set text(size: 10pt)

= Marker

Roll width #roll, marker length #calc.round(layout.stripLength, digits: 2),
efficiency #calc.round(layout.utilization * 100, digits: 1)%,
#layout.placements.len() pieces. Scaled to fit the page.

#box(width: layout.stripLength * unit, height: roll * unit, stroke: 0.5pt, {
  for placed in layout.placements {
    let outline = pattern.parts.at(placed.part).points.map(p => {
      let q = turned(p, placed.rotationDegrees)
      ((q.at(0) + placed.x) * unit, (roll - q.at(1) - placed.y) * unit)
    })
    place(polygon(fill: luma(225), stroke: 0.5pt, ..outline))
  }
})
`
