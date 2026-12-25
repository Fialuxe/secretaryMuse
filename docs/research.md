# 頭の中でタスクはどう扱われているか

2026-12-25調べ。論文の本文は開けず、検索結果の要約と抄録に基づく。数値を引用する前に原典を確認すること。

## わかっていること

| 頭の中 | 根拠 | 確かさ | 設計への意味 |
|---|---|---|---|
| はっきり扱えるのは1つ、すぐ手が届くのは4つ前後。残りはうっすら活性化しているだけ | [Oberauer, Cowanら](https://pmc.ncbi.nlm.nih.gov/articles/PMC3840432) | 階層は有力。1つか複数かは論争中 | 全部を同じ濃さで見せない |
| 離れた目的は薄れ、手がかりがあると戻れる | [Memory for Goals](https://pmc.ncbi.nlm.nih.gov/articles/PMC10896823) | 有力。薄れる理由は論争中 | 題名だけでなく、離れる直前の言葉を残す |
| 前頭極が、中断した課題を保留にして後で戻す | [Koechlin & Hyafilの紹介](https://psychologyreview.blogspot.com/2008/03/anterior-prefrontal-function.html) | 役割には[異論あり](https://pmc.ncbi.nlm.nih.gov/articles/PMC12588682/) | 何段も深く潜ったら、戻り道は外で持つ |
| 計画は上から順に立てず、気づいたところから抽象と具体を行き来する | [Hayes-Roth 1979](https://www.raubal.ethz.ch/Courses/geog596/Hayes-Roth_cognitive_model_of_planning_79@2007-10-14T11;03;00.pdf), [Wenzl 2024](https://onlinelibrary.wiley.com/doi/10.1111/cogs.13444) | 有力 | 最初から木の形にしない |
| 用事は、気がかりや周りの手がかりから勝手に浮かぶ | [Kvavilashvili & Rummel](https://uhra.herts.ac.uk/id/eprint/8599/1/On_the_Nature_of_Everyday_Prospection.pdf) | 有力 | 関係ない思いつきも、その場で受け止める |
| 概念同士の関係も、空間の地図に似た信号で表される | [Constantinescu 2016](https://pmc.ncbi.nlm.nih.gov/articles/PMC5248972) | fMRIの間接的な証拠。タスクの地図を示したものではない | 近さと場所に意味を持たせ、勝手に動かさない |
| 早すぎる構造化は負担になる。後から少しずつ形にするとよい | [Shipman & Marshall 1999](https://people.engr.tamu.edu/shipman/formality-paper/harmful.html) | 設計経験からの主張 | 線や種類は後から。AIが下書きする |
| 分類は難しい。積んだ山は、思い出すきっかけにもなる | [Malone 1983](https://www.doi.org/10.1145/357423.357430) | 小規模な面接 | 散らかった状態を許す |
| 曖昧な絵は、新しい解釈を生むことがある | [Tversky](https://www.tc.columbia.edu/faculty/bt2158/faculty-profile/files/2002_Tversky_Whatdosketchessayaboutthinking.PDF) | [結果は割れている](https://www.research.ed.ac.uk/en/publications/a-sketch-is-not-enough-dynamic-external-support-increases-creativ/) | はっきりしないものは、はっきりさせずに見せる |
| 外に預けるのは有効。「何を」より「いつ」の手がかりが効く可能性 | [Gilbert 2022](https://link.springer.com/article/10.3758/s13423-022-02139-4) | 有力。後半は個別研究 | 待ちは「何が起きたら動くか」で持つ |
| 心の映像の鮮明さは人によって大きく違う | [アファンタジア研究](https://pmc.ncbi.nlm.nih.gov/articles/PMC7856239) | 有力 | 万人の「頭の中の見た目」はない |
| 出来事を「全体と部分」の入れ子で捉える。入れ子は目的と小さな目的に対応する | [Zacks & Tversky 2001](https://profiles.wustl.edu/en/publications/event-structure-in-perception-and-conception/) | 有力 | どの考えも中に考えを持てる |
| 計画の研究では、分解（含まれる）と順番を別の情報として持つ | [HTN計画の概説](https://arxiv.org/pdf/1403.7426) | 工学の定番。人の頭の証拠ではない | 含まれると順番を混ぜない |
| 「確かめる→動く→確かめる」を入れ子で繰り返す | [TOTE（Botvinickの総説）](https://pmc.ncbi.nlm.nih.gov/articles/PMC2957875) | 古典的なモデル | 中身が終わったら、全体も終わりか本人に聞く |
| 細かい手順は最初から全部は挙がらない | [計画の見積もり研究](https://dlab.sauder.ubc.ca/sjdm/journal/16/16101/jdm16101.html) | 分けて考えさせる効果は結果が割れている | 後から増える前提にする |

## 全体図の形

| 選んだ形 | 根拠 | 確かさ |
|---|---|---|
| 入れ子は囲いで描く | 囲われたものは、近さや類似に逆らってもまとまって見える（[Palmer & Rock 1994](https://link.springer.com/content/pdf/10.3758/BF03200760.pdf)） | 有力。タスク図で確かめたものではない |
| 繰り返しは輪にせず、回ごとの段にそろえる | 人は循環も線で描きがち（[Tversky 2011](https://onlinelibrary.wiley.com/doi/full/10.1111/j.1756-8765.2010.01113.x)） | 割れている。見せられると円を好み、[円の図が向くという実験](https://link.springer.com/chapter/10.1007/978-3-642-14600-8_28)もある。修正は毎回中身が進むので線を選んだ |
| 地図と同じ向き（下から上）、同じ規則で並べる | 場所が安定していると覚えやすい（[Data Mountain](https://www.microsoft.com/en-us/research/publication/data-mountain-using-spatial-memory-for-document-management/)） | 有力 |
| 図にする | 階層の課題では[箇条書きの方が速かった実験](https://chisel.cs.uvic.ca/pubs/fu-ISWC2013.pdf)がある | 反対の証拠。探す速さより、ひと目で形をつかむことを優先した |

個人のタスクの入れ子・順番・繰り返しを、図と一覧で直接比べたCHI論文は見つからなかった。

## 以前の説明の訂正

- 「未完了のことは頭に残り続ける」（ツァイガルニク効果）は、[2025年のメタ分析](https://econpapers.repec.org/article/palpalcom/v_3a12_3ay_3a2025_3ai_3a1_3ad_3a10.1057_5fs41599-025-05000-w.htm)で記憶の優位が確認されなかったと報じられている。途中のことを再開したがる傾向は残った。
- 「計画を決めると軽くなる」は[Masicampo & Baumeister 2011](https://users.wfu.edu/masicaej/MasicampoBaumeister2011JPSP.pdf)による。ただし不安までは減らなかった実験がある。

## わかっていないこと

人が自分のタスクの広がりを、頭の中で実際にどんな姿で感じているかを直接調べた研究は見つからなかった。ここは本人に聞き、試すしかない。
