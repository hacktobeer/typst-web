export const sample = `#set page(paper: "a5", margin: (x: 1.5cm, y: 1.7cm))
#set text(font: "New Computer Modern", size: 10.5pt)
#set heading(numbering: "1.")
#set par(justify: true)
#show link: set text(fill: rgb("#00afc6"), weight: 600)
#show link: underline

= Typst Web

Welcome to your local Typst playground. Type anywhere in the editor on the
left and this preview updates as you go.

= Basics <basics>

Typst is a _markup_ language. It describes not just the content, but also the
structure and formatting of a document. Surround a word with underscores to
_emphasize_ it, or start a line with an equals sign to create a heading.

- Use *strong emphasis* for important words
- Refer to a section with @basics
- Typeset math: $a, b in { 1/2, sqrt(4 a b) }$

That is just the surface. Typst also has scripting, styling, introspection,
and a package ecosystem.

= Next steps

Read the tutorial at https://typst.app/docs/tutorial, or open a document of
your own with *File → Upload*.

#let tip(body) = block(
  fill: rgb("#e6f7f9"),
  stroke: (left: 3pt + rgb("#00afc6")),
  inset: (x: 10pt, y: 8pt),
  radius: 3pt,
  body,
)

#tip[Everything runs locally. The compiler on this machine renders every page.]
`;
