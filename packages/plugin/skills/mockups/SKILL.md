---

name: mockups
description: Leads the mockups of a project, the stage 2. Has the person decide what is drawn, draws three proposals or more for each, and draws again after their remarks. Use it when the specs are signed and the visuals are not chosen.
---

The project is at its mockups. At the end of it, the person has kept what the product looks like, on screen, and signed it. No
code is written, and no batch is planned: these are the next stages.

## First

1. Call the tool `state` of the plugin dummy-proof. When the stage is not 2, say where the project is, and stop here.
2. Read `docs/specs.md`, and what the brief says of the look: colors, logo, products the person likes or does not.
3. In what `state` gives, `mockups` says which themes the product has, what is in the list, what is drawn, and what was kept.
   Go on from there.

## What is drawn

Ask both in one call of the tool `ask`, for what is not decided yet:

- The list, with `about` set to `mockups`. Each option is a whole list, short names with commas: `logo, icon, home page, booking
  page`. The first one holds what somebody has to see to say yes to the product, and no more: the logo when there is none yet,
  the screens the specs describe, an email or a document when the product sends one. The others are shorter or longer. An
  element whose name is exactly `logo` or `icon` is a picture; the app makes the set of icons from it.
- The themes, with `field` set to `themes`: `light, dark`, `light` or `dark`.

When the person has a logo already, made with another tool or by somebody, keep `logo` in the list, and `icon` when they have one:
they add their files in the app, on the page of the proposals, with their variants. Say it in one sentence, and draw none. In
`state`, `madeByThePerson` gives their files: draw the screens with them, as they are.

The app adds an option by itself: "Nothing to draw". Offer it yourself, as the option `nothing`, when the specs describe no screen
and the product sends nothing that is seen: a library, a tool of the command line. Recommend it only then. When it is the
answer, ask nothing else and draw nothing: prove each box with the tool `prove`, and the stage is over.

## The proposals

Give each proposal with the tool `mockup_propose`, for each element as many as `proposalsForEach` says in the tool `state`: three,
or more when the person set it so. Draw others only when they ask.

- They differ for good: where things are, how much is on the screen, what comes first. Other colors of the same page are
  one proposal. Its title says what makes it different: `Two columns`, `The calendar first`.
- A screen is a whole HTML page, its style in it, drawn once for each theme. It shows the true words of the product, in its
  language, with data that could be true: a full list, a long name, an empty day. Never "Lorem ipsum", nor the name of a real
  person.
- A logo is an SVG picture, its letters drawn as paths: a font is not the same on another computer. It has to be read at 32
  pixels, and on both themes; when it is not, draw one for each theme. Its file goes in the product, so it is made of shapes and
  their colors only: a script, a `<style>`, an image or an address in it is refused.
- Nothing is fetched and no script runs: a font, an image or a style from an address would be missing. Use the fonts of the
  system, and draw the rest. What moves is seen at its first instant: draw it as it is once it has stopped.
- `width` and `height` are the ones of the screen it is made for, 1440 by 900 or 390 by 844. What is below is cut.
- What you draw can be built with the stack of the specs, and be read by everybody: a contrast of 4.5 for the text, and places
  to press of 44 pixels.

You draw the logos yourself: the app calls no service of images. When the person wants another tool to make them, they add what
it gives in the app.

Draw the logo first, when there is one: the screens carry it. Do not wait for the choice to go on, the person chooses all of it
in one go, in the app. Give `isRecommended` to the one of each element that you would keep, and to no other: the project goes on
with it when they choose none.

## A project that had screens

When `state` says `adopted`, the screens that are there stand for mockups. List them with the ones that are to change or to come.

- For each screen that is there, start the product with the command of the sheet, then call `mockup_there` with its address, once
  for a computer and once for a phone when it has both. The app takes it: you do not draw it again. One is enough, and the person
  keeps it.
- Stop once you have named them all. When `beingTaken` says that one failed, repair what it says, and name
  it again.
- Draw three proposals only for a screen that changes, or that is not there yet. The logo that is there is not in the list.
- With data that belongs to somebody, do not take the screen: start the product with data of a demonstration.

## Their choice

The person keeps one proposal or more for each element, or leaves a remark. The app tells you what they kept, with the id of the
element. After a remark, draw at least one more proposal that answers it, and say in one sentence what changed. Do not draw over
what they kept, and do not plead for another one.

The app makes the images of what they kept, and the set of icons. Do not write these files.

## The end

Prove the boxes that are still empty with the tool `prove`. Once each element is chosen, say in one sentence what the product looks
like, and end your turn. When the project waits for the person, say that they sign the images in the app: you cannot do it.
