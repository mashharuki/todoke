/**
 * English for every Japanese text passed to `t()` / `msg()`. The key is the Japanese text.
 * Terms: 給付 = paid out, 精算 = settle, 拠出 = fund, 返還 = return, 失効 = expired.
 */
export const en: Record<string, string> = {
  "Todoke｜圏外でも、まず水を買える": "Todoke | Aid that works even with no signal",

  // shared
  "{message}（{code}）": "{message} ({code})",
  "API に接続できません": "Cannot reach the API",
  コピー: "Copy",
  コピーしました: "Copied",
  県: "Prefecture",
  支援団体: "NGO",
  給付: "Paid out",
  返還: "Return",
  返還済み: "Returned",
  精算: "Settle",
  拠出: "Fund",
  確認中: "Checking",

  // top bar, navigation, intros
  "API 確認中": "Checking API",
  "API 接続中": "API connected",
  "API に届きません": "API unreachable",
  ホーム: "Home",
  運営: "Operator",
  世帯: "Household",
  店舗: "Shop",
  "Todoke のホームへ": "Todoke home",
  画面の切り替え: "Switch screen",
  ホーム画面に追加: "Add to home screen",
  言語: "Language",
  "運営（県・支援団体）の画面": "For operators (prefecture and NGOs)",
  "被害の観測を確定し、拠出した資金が誰に給付され、いつ戻ったかを見守る。":
    "Confirm the damage observation, then follow who received the donated funds, and when unused funds came back.",
  被災した世帯の画面: "For affected households",
  "つながる場所で、支援パスを受け取る。受け取ったあとは、圏外でも店で使える。":
    "Get your aid pass where there is a connection. Once you have it, you can use it at a shop even offline.",
  協力店の画面: "For participating shops",
  "圏外でも、パスの署名を確かめて受け付ける。つながったら、自動で精算に回る。":
    "Accept passes even offline by checking their signature. When the network returns, receipts are settled automatically.",

  // home
  "圏外でも、": "Even with no signal, ",
  "まず水を買える。": "you can buy water first.",
  "店の代金は、つながる場所から払う。": "The shop is paid later, where the network returns.",
  "このデモが示す 4 つの層": "The four layers this demo shows",
  資格: "Eligibility",
  "ZKP と被害オラクル": "ZK proof and damage oracle",
  "RLUSD の Escrow": "RLUSD escrow",
  寄付元: "Donors",
  県と支援団体を別々に追跡: "Prefecture and NGO tracked separately",
  期限後に自動で戻る: "Unused funds return automatically",
  "あなたは、どの立場ですか": "Which one are you?",
  "運営（県・支援団体）": "Operator (prefecture / NGO)",
  "被害の観測を XRPL に確定し、拠出・給付・返還を台帳で見守る。":
    "Confirm the damage on XRPL and watch funding, payouts and returns on the ledger.",
  運営の画面へ: "Operator screen",
  被災した世帯: "Affected household",
  "資格を端末の中で証明して、支援パスを受け取る。":
    "Prove eligibility on your own device and receive an aid pass.",
  世帯の画面へ: "Household screen",
  協力店: "Participating shop",
  "圏外でもパスを受け付け、つながったら精算してもらう。":
    "Accept passes offline and get settled once connected.",
  店舗のレジへ: "Shop register",
  "{go} →": "{go} →",
  デモの進め方: "How the demo goes",
  操作の順序: "Order of steps",
  "運営が、観測を確定する": "The operator confirms the observation",
  "世帯が、パスを発行する": "The household issues a pass",
  "店が、レジで受け付ける": "The shop accepts it at the register",
  "運営が、台帳で給付と返還を確かめる": "The operator checks payouts and returns on the ledger",

  // operator
  被害の観測を確定する: "Confirm the damage observation",
  運営の操作: "Operator action",
  "公開の報告から断水戸数を AI で抽出し、原文の引用と照合して採点。結果を XRPL の Oracle に記録して、読み戻す。":
    "Extract the number of households without water from a public report with AI, check it against the quoted source, and score it. The result is written to an XRPL Oracle and read back.",
  観測データ: "Observation data",
  "採点して Oracle に確定する": "Score and confirm on the Oracle",
  "Oracle が確定しませんでした。API に XRPL_ORACLE_SEED が未設定だと、採点までで止まり発券できません。":
    "The Oracle was not confirmed. Without XRPL_ORACLE_SEED on the API, it stops after scoring and no pass can be issued.",
  "次は、世帯に渡す": "Next: hand it to a household",
  "確定した観測は、世帯の画面から使えます。同じ端末なら、そのまま開くだけです。別の端末には、リンクを渡します。":
    "The confirmed observation is used from the household screen. On this device just open it; for another device, share the link.",
  世帯の画面を開く: "Open the household screen",
  世帯向けリンクをコピー: "Copy household link",

  // ledger
  "台帳（拠出元別、1 単位 = 1 RLUSD）": "Ledger (by donor, 1 unit = 1 RLUSD)",
  "台帳（XRPL）": "Ledger (XRPL)",
  "県と支援団体の拠出が、誰の分として、いつ給付され、いつ戻ったか。取引ハッシュから、台帳で確かめられる。":
    "Whose funds from the prefecture and the NGO were paid out, when, and when they came back. Verify each one on the ledger from its transaction hash.",
  期限切れの未使用分を返還する: "Return expired unused funds",
  "毎分、自動でも返還されます。": "This also runs automatically every minute.",
  凡例: "Legend",
  ロック済み: "Locked",
  拠出元: "Donor",
  "配分済み（未使用）": "Allocated (unused)",
  "給付（店へ精算）": "Paid to shop",
  "失効（返還待ち）": "Expired (to return)",
  "まだ支援パスは発行されていません。": "No aid pass has been issued yet.",
  "裏付け: {state}": "Funding: {state}",
  "県 給付 {a}・返還 {b}／支援団体 給付 {c}・返還 {d}":
    "Prefecture paid {a}, returned {b} / NGO paid {c}, returned {d}",
  "確定した取引（{n} 単位）": "Confirmed transactions ({n} units)",
  作成中: "Creating",
  "ロック済み（未使用）": "Locked (unused)",
  精算中: "Settling",
  未使用: "Unused",
  失効: "Expired",
  "{total} 単位（県 {pref}、支援団体 {ngo}、給付 {paid}、返還 {back}）":
    "{total} units (prefecture {pref}, NGO {ngo}, paid out {paid}, returned {back})",
  "API に XRPL のウォレットが設定されていないため、資金の追跡は無効です":
    "Fund tracking is off because the API has no XRPL wallets configured",
  ダッシュボードを取得できません: "Could not load the ledger",
  "期限切れの {due} 単位の返還を開始しました": "Started returning {due} expired units",
  返還を開始できません: "Could not start the return",

  // household
  支援パスを受け取る: "Get your aid pass",
  つながる場所で: "Needs a connection",
  "資格の証明は、この端末の中で作る。世帯の秘密は、端末の外に出ない。":
    "The eligibility proof is made on this device. Your household secret never leaves it.",
  "まだ、運営が被害の観測を確定していません。":
    "The operator has not confirmed a damage observation yet.",
  運営の画面で観測を確定する: "Confirm it on the operator screen",
  "運営が確定した観測を、読み込んでいます…": "Loading the observation the operator confirmed…",
  "観測がまだ確定していません。運営の画面で確定してから、開き直してください。":
    "The observation is not confirmed yet. Confirm it on the operator screen, then reopen this page.",
  "この観測は見つかりません。運営の画面で確定し直してください":
    "This observation was not found. Confirm it again on the operator screen.",
  "1. あなたのゾーンを選ぶ": "1. Choose your zone",
  対象ゾーン: "Zone",
  "2. この端末の世帯を登録する": "2. Register this device's household",
  "この端末の世帯を選んだゾーンに登録する（平時の操作）":
    "Register this device's household in the chosen zone (a peacetime step)",
  "初回だけ。登録済みの端末では不要です。": "First time only. Not needed on a registered device.",
  "この端末の世帯を {zone} に登録しました": "Registered this device's household in {zone}",
  "この環境では、世帯の登録は登録機関（運用者）だけが行えます。登録を依頼してください":
    "In this environment only the registrar can register households. Please ask them to register you.",
  "登録できません: {error}": "Cannot register: {error}",
  "3. 使う店を決めて、パスを出す": "3. Pick a shop and issue the pass",
  使う店舗のアドレス: "Shop address to use",
  "有効期間（秒。60〜2592000、既定は 1 日）": "Validity (seconds, 60 to 2592000; default 1 day)",
  支援パスを発行する: "Issue aid pass",
  "資格の証明を、この端末で生成しています…": "Creating the eligibility proof on this device…",
  "この端末の世帯は、このゾーンに登録されていません（先に登録してください）":
    "This device's household is not registered in this zone (register it first)",
  "発券できません: {error}": "Cannot issue the pass: {error}",
  "次は、店で使います。": "Next, use it at a shop.",
  店舗のレジの画面へ: "Go to the shop register",

  // ticket
  基本: "Basic",
  上乗せ: "Top-up",
  "配給券 ／ TODOKE PASS": "RATION TICKET / TODOKE PASS",
  ゾーン: "Zone",
  使える店: "Shop",
  有効期限: "Expires",
  期限切れ: "Expired",
  あとわずか: "Almost out",
  残り: "Left",
  返還へ: "Returning",
  "発行しました: {amount} RLUSD（{tier}）／有効期限 {expiry}":
    "Issued: {amount} RLUSD ({tier}) / expires {expiry}",
  "QR の中身（文字列）を見る": "Show what the QR holds (text)",
  "店のレジで読み取るための、支援パスの QR コード":
    "QR code of the aid pass, to be read at the shop register",
  "店のレジで、この QR を読み取ってもらいます。圏外でも使えます。":
    "Have the shop register read this QR. It works with no signal.",
  "Apple ウォレットに追加": "Add to Apple Wallet",
  "ウォレットへの追加は、iPhone の Safari で開いてください。":
    "To add it to Wallet, open this page in Safari on an iPhone.",

  // register
  レジ: "Register",
  圏外でも可: "Works offline",
  "パスの署名と期限は、端末の中だけで確かめる。通信がなくても、受け付けて残高を減らす。":
    "The pass signature and expiry are checked on this device alone. With no connection it still accepts the pass and lowers the balance.",
  "残高（RLUSD）": "Balance (RLUSD)",
  "公開鍵: {state}": "Public key: {state}",
  "未取得（一度オンラインで開いてください）": "Not fetched (open once while online)",
  取得して端末に保存しました: "Fetched and saved on this device",
  "端末に保存した鍵を使用中（圏外）": "Using the key saved on this device (offline)",
  "受付記録 {n} 件": "{n} receipts",
  店舗のアドレス: "Shop address",
  "支援パス（QR の文字列）": "Aid pass (the QR text)",
  "世帯の画面で発行したパスの文字列を、ここに貼り付けます":
    "Paste the pass text issued on the household screen here",
  "カメラで QR を読み取る": "Scan the QR with the camera",
  "QR を読み取りました。金額を入れて、受け付けてください。":
    "QR read. Enter the amount and accept it.",
  "カメラを起動しています…": "Starting the camera…",
  "世帯の画面の QR を、枠の中に映してください":
    "Point the camera at the QR on the household screen",
  "カメラの使用が許可されていません。ブラウザの設定で許可するか、文字列を貼り付けてください":
    "Camera access is not allowed. Allow it in the browser settings, or paste the text.",
  "この端末ではカメラを使えません（HTTPS のページが必要です）。文字列を貼り付けてください":
    "The camera is not available here (it needs an HTTPS page). Paste the text instead.",
  カメラを閉じる: "Close the camera",
  "支払い金額（RLUSD）": "Amount to pay (RLUSD)",
  "例: 1": "e.g. 1",
  受け付ける: "Accept",
  "受付済みです（二重には引き落としません）。": "Already accepted (it is not charged twice). ",
  "受け付けました。": "Accepted. ",
  "残高 {balance} RLUSD": "Balance {balance} RLUSD",
  "受け付けできません: {reason}": "Cannot accept: {reason}",
  "受付記録（{n} 件）": "Receipts ({n})",
  "受付記録は、通信できるようになると自動で精算拠点へ送られます（15 秒ごとに、完了するまで再送）。":
    "Receipts are sent to the settlement hub automatically once you are connected (retried every 15 seconds until done).",
  今すぐ送る: "Send now",
  "RLUSD （残高 {balance}）": "RLUSD (balance {balance})",
  精算待ち: "Awaiting settlement",
  "✓ 精算済み": "✓ Settled",
  "精算: {done} 件が完了、{waiting} 件が待機中": "Settlement: {done} done, {waiting} waiting",
  "（却下 {n} 件: {list}。あとで自動で再送します）":
    " ({n} rejected: {list}. They will be sent again automatically.)",
  "。完了するまで自動で再送します": ". Sent again automatically until done.",
  "精算拠点につながりません。つながり次第、自動で送ります":
    "Cannot reach the settlement hub. It will be sent as soon as you are connected.",
  パスの形式が正しくありません: "The pass format is not valid",
  "署名が正しくありません（偽造または別の発行元）":
    "The signature is not valid (forged or from another issuer)",
  このパスは別の店舗向けです: "This pass is for another shop",
  パスの有効期限が切れています: "The pass has expired",
  残高が足りません: "Not enough balance",
  同じ受付IDで内容が違います: "The same receipt ID has different contents",
  金額が正しくありません: "The amount is not valid",
  "1 RLUSD 単位の金額だけ受け付けられます（精算の最小単位）":
    "Only whole RLUSD amounts are accepted (the smallest settlement unit)",

  // run result
  受信: "Received",
  採点: "Scored",
  "Oracle 送信": "Oracle submitted",
  "Oracle 確定・読み戻し": "Oracle confirmed",
  進捗: "Progress",
  "給付 {tier}": "Grant {tier}",
  "保留（{missing}）": "On hold ({missing})",
  対象外: "Not eligible",
  優先度: "Priority",
  "{zone} 断水:": "{zone} water outage:",
  "{n} 戸": "{n} households",
  "（原文 p.{page}「{quote}」と一致）": "(matches source p.{page} “{quote}”)",
  "保留（{reason}）": "On hold ({reason})",
  "Oracle 取引:": "Oracle transaction:",
  店舗の口座: "Shop account",
  "（台帳 {ledger}）": " (ledger {ledger})",
  "失敗: {message}": "Failed: {message}",
};
