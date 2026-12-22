Fonts used by Hanzi Grid
========================

ukai-cn.ttf
  A MODIFIED VERSION of "AR PL UKai CN" (face 0 of source/ukai.ttc), Copyright 1999 Arphic
  Technology Co., Ltd., licensed under the Arphic Public License (LICENSE-ukai.txt, unchanged).
  Changed on 2026-12-17 with fontTools (tools/make_fonts.py): reduced to the characters of
  通用规范汉字表 (2013, data/common8105.txt) that the font contains, plus 〇 (the zero in
  二〇二六年), and Chinese punctuation (。，、！？：；“”‘’《》…—); hinting removed. (First made
  on 2026-10-29; the 2026-12-17 run only added 〇, no other glyph changed.)
  The same notice is written into the font's "Description" name record.
  The original font is kept unchanged in source/ukai.ttc.

noto-sans-sc.ttf
  A MODIFIED VERSION of "Noto Sans SC" (source/NotoSansSC[wght].ttf from github.com/google/fonts,
  ofl/notosanssc), Copyright 2014-2021 Adobe, licensed under the SIL Open Font License 1.1
  (OFL-notosanssc.txt). Changed on 2026-10-29 with fontTools (tools/make_fonts.py): the Regular
  (400) weight was taken from the variable font, then reduced to the characters of
  通用规范汉字表 plus Latin letters, pinyin tone letters, punctuation and the arrow →;
  hinting removed.
  The name does not use the Reserved Font Name "Source".

Windows' KaiTi (the default handwriting font) is NOT in this folder or anywhere in the app: the
app reads it from the owner's own computer while it runs (js/kai-font.js). ukai-cn.ttf is the
backup used where KaiTi can't be read.

Both modified fonts are freely available with the app at
https://johnbui765.github.io/CHINESE-HANDWRITING-PRACTICE-1/, as the licences ask.
