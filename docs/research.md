# 頭の中でタスクはどう扱われているか

2026-12-25調べ。「全体図の形と色」以外は論文の本文を開けず、検索結果の要約と抄録に基づく。数値を引用する前に原典を確認すること。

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

## 全体図の形と色

ここは本文を読んで確かめた。読めなかったものは「要約のみ」と書く。

| 決めたこと | 根拠 | 限界 |
|---|---|---|
| 一覧ではなく図 | 字下げと図の比較で、全体をつかむには図、照合には字下げが向くと著者は述べる（[Fu 2013](https://chisel.cs.uvic.ca/pubs/fu-ISWC2013.pdf)、36人） | 照合の正しさは、難しい課題で字下げが上（0.69対0.54）。時間の差は有意でない。題材は用語の体系で、タスクではない |
| 入れ子は囲い | 囲われたものはまとまって見える（[Palmer & Rock 1994](https://link.springer.com/content/pdf/10.3758/BF03200760.pdf)、要約のみ）。下の計測で樹形図が読めなかった | 「中に」という言葉と囲いの相性は、速さの平均では有意差なし（[Ziemkiewicz 2008](https://media.eagereyes.org/papers/2008/Ziemkiewicz-InfoVis-2008.pdf)、33人） |
| 塗りは「今できる」1種類だけ | 目立ちやすさは、周りとの差と、周りどうしがそろっていることで増す。色は確実に注意を導く（[Wolfe & Horowitz 2017](https://search.bwh.harvard.edu/new/pubs/FiveFactors_Wolfe-Horowitz_2017.pdf)） | 総説。この画面で測ったものではない |
| 状態は色だけでなく言葉でも書く | 色だけで情報を伝えない（[WCAG 1.4.1](https://www.w3.org/WAI/WCAG21/Understanding/use-of-color)）。タスク表示の試用で、題名は最初から出してほしいと全員が答えた（[TaskAmbient](https://vtechworks.lib.vt.edu/server/api/core/bitstreams/f94430f2-9842-4914-8aa6-f1c6c4a433f0/content)、7人） | 後者は小規模な学位論文 |
| 普段の画面は、今と次だけくっきり、残りをぼかす | ぼけた中のくっきりした1つは一瞬で見つかり、探す速さは色と有意差なし（[Kosara 2002](https://www.cvast.tuwien.ac.at/sites/default/files/bibcite/168/kos_vissym2002.pdf)） | 弱いぼかしでは効かない。文字ではなく楕円での実験 |
| 繰り返しは輪にせず、回ごとの段 | 変化を問う問題は、輪より線の図で19〜30%高得点（[2024年の実験](https://www.mdpi.com/2227-7102/14/4/403)、684人） | 生き物の一生の図での結果。円の方が向くとする研究もある（要約のみ） |

### 測って落としたもの（スマホ幅390px）

| 案 | 例（21個）の文字 | 45個の文字 | 判定 |
|---|---|---|---|
| 樹形図 | 3.6px | 1.4px | 読めない |
| 囲いを縮小（前の版） | 11.6px | 8.8px | 12pxに届かない |
| 字下げ | 15px | 15px | 読めるが、前後と同時が見えない |
| 囲いを幅に流し、関係ない枝をたたむ（採用） | 13px以上 | 13px以上 | 45個で1.4画面 |

前の黄色は白地との差が1.1〜1.4倍で、必要な3倍（[WCAG 1.4.11](https://www.w3.org/WAI/WCAG21/Understanding/non-text-contrast)）に届かなかった。今の青は5.6〜7.7倍、暗い画面の淡い青は5.9〜8.9倍。
合格線の12pxは自分たちで決めた値。人による確認はまだない。

## 以前の説明の訂正

- 「階層の課題では箇条書きの方が速かった」は誤り。Fu 2013 の時間の差は有意ではなかった。
- 「未完了のことは頭に残り続ける」（ツァイガルニク効果）は、[2025年のメタ分析](https://econpapers.repec.org/article/palpalcom/v_3a12_3ay_3a2025_3ai_3a1_3ad_3a10.1057_5fs41599-025-05000-w.htm)で記憶の優位が確認されなかったと報じられている。途中のことを再開したがる傾向は残った。
- 「計画を決めると軽くなる」は[Masicampo & Baumeister 2011](https://users.wfu.edu/masicaej/MasicampoBaumeister2011JPSP.pdf)による。ただし不安までは減らなかった実験がある。

## わかっていないこと

人が自分のタスクの広がりを、頭の中で実際にどんな姿で感じているかを直接調べた研究は見つからなかった。ここは本人に聞き、試すしかない。

## 使って出た問題の原因（2026-12-26）

ミューズから実際に使い、9件の問題が出た。1件ずつ直さず、原因で束ねると3つだった。

| 原因 | 出た症状 | 直し方 |
|---|---|---|
| 何でもいつか終わる前提で、`done` 1つに「やり終えた」「もう考えなくていい」「先へ進める」を兼ねさせた | 「いつか」だけの包みが終わり扱い、習慣がずっと今できる、分かれ道を書けない | 終わるものと終わらないものを分ける。通らなかった道は、完了とは別に、分かれ目の結果から毎回求める |
| 日付と大事さを題名に埋めた（AIへの指示がそうなっていた） | 優先順位と日付の重なりが見えない | 締切・やる日・候補日・いちばん大事を、別の項目で持つ |
| 地図の中身と見ている状態を混ぜ、同じ判断を場所ごとに書いた | 一覧ごとに「今できる」が違う、見る場所を変えただけで元に戻せない、focus が黙って消える、later を毎回全部返す必要がある | 判断を `status` に集める。中身だけを比べて元に戻せるかを決める。later は増減だけ受け取る |

続けて出た5件も、1つの値に2つの意味を持たせていたことが原因だった。

| 兼ねていたもの | 出た症状 | 分け方 |
|---|---|---|
| 最後に触った時と、待ち始めた時 | 待ちを編集すると日数が0に戻る | `since` を別に持つ。相手の番になった時から数える |
| 決まった日と、候補 | 候補が1つだと、日程を決める作業が休みになる。幅を書けない | `maybe` を別に持つ。幅も書ける |
| その日を使う予定と、期限 | 締切が同じだけでも衝突に見える | 重なりの種類を分ける |
| 両方要る合流と、どちらかでいい合流 | 分かれ道の先が、両方終わらないと進めないように読める | 矢印が来た道をたどり、同時に通らないものは「どちらか」と書く |

見逃した理由: それまでの確認が、卒業研究という「いつか終わる1本道」の例だけだった。今は、でたらめに作った地図150枚で、どの一覧も同じ判断になるかを確かめている。

参考にした前例（検索結果の要約で読んだもので、本文は読んでいない）:
- [達成する目標と、保ち続ける目標は、終わり方が違う](https://research.tudelft.nl/files/122932555/j36.pdf)
- [通らなかった枝を、成功とも失敗とも別の状態で持つ](https://www.astronomer.io/docs/learn/airflow-trigger-rules)
- [締切と、その日の予定を分ける](https://www.gnu.org/software/emacs/manual/html_node/org/Deadlines-and-Scheduling.html)、[習慣を特別な種類として扱う](https://orgmode.org/manual/Tracking-your-habits.html)
- [元に戻す履歴に、見ている場所を入れない](https://grida.co/docs/wg/feat-history/)
