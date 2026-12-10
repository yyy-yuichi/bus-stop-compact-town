# 静的サイト公開手順

公開マップは国のバス停4,418レコード、市の登録点972件（岩国800＋光172）、個別の乗り場と暮らしの施設を扱います。GitHub Actionsの検証・Pagesは `VITE_PRESENTATION_RELEASE=1` でビルドし、`scripts/presentation-files.mts` の許可リストを使います。原本や作業用ソースを配信せず、`verify-release.mjs` で実配信物を検査します。

公開版の個別乗り場と入口経路には `VITE_BOARDING_STUDY=1` と `VITE_ENTRANCE_STUDY=1` が必要です。GitHub Actionsでは設定済みです。

おのだ7地点の旧徒歩試作、`review.html` の比較画面、光市ぐるりんバスの `route-living.html` は、発表版から導線・HTML・専用データを除外します。通常のおのだの施設・停留所は公開マップに残ります。試作のソース、時刻表・運行日・予約条件の検証原本、テストはリポジトリで維持します。開発時は `VITE_PRESENTATION_RELEASE` を外して既存の試作ページを再現できます。 [光市の検証記録と元の保存先](route-living-pilot-20260914.md)

発表版のビルドは同じ原データから、内容ハッシュ付きの圧縮ファイルを生成します。国の代表点を先に表示し、市の登録点・乗り場、施設情報を読み込み次第追加します。施設データはビルド時に現況や案内を反映し、圧縮ファイルを読めない場合は原データから従来と同じ処理で表示します。配信物検査では新しい圧縮ファイルと利用者向け原データの両方を照合します。

位置確認用PDFは問い合わせ準備資料であり、GitHubのソース・配信物へ含めない。本人限定の確認環境で必要な場合だけ、別の `VITE_CONFIRMATION_DOCUMENT=1` を設定してリンクとPDFを含める。

2026-09-12の徒歩圏統合では、国の4,418件を3,946計算起点に対応付け、3,657地点の事前計算結果をCloudflare R2から取得します。289地点は接続不可として案内します。公開前にGitHubのrepository variable `WALK_DATA_URL` が実際の配信URLに設定されている必要があり、未設定ではPages workflowが停止します。ローカルで本番用にビルドする場合も、同じ値を環境変数 `VITE_WALK_DATA_URL` に設定します。[R2設定](WALK-DATA-R2.md)を参照してください。設定済みURLの読み取り・CORS確認と、公開後の実ブラウザー確認を行います。

## 再作成

Node.js 24でプロジェクト直下から実行します。

```sh
npm ci
export VITE_PRESENTATION_RELEASE=1 VITE_BOARDING_STUDY=1 VITE_ENTRANCE_STUDY=1
# VITE_WALK_DATA_URL と各乗り場の公開フラグも pages.yml と揃える
npm run build
node scripts/verify-release.mjs
npm run test:places
npm run test:boarding
npm run test:nearby
npm run test:boarding-walking
python scripts/test-osm-facilities.py
npm run preview
```

`npm run build`は商業施設データを検証してからdistを生成します。GitHub Actionsも同じ検証とビルドを実施し、static-siteという成果物を14日間保存します。このworkflowにはデプロイ処理がありません。正式保存は案件のGoogle Driveフォルダです。

## 配置するもの

公開用ZIPを展開した中身（index.html、about.html、third-party-notices.txt、assets、data）を静的ホスティングの公開ディレクトリへ配置します。ソース一式ZIPやプロジェクト全体を公開ディレクトリに置かないでください。

- ビルドコマンド：`npm run build`
- 出力ディレクトリ：`dist`
- サーバー側処理・APIキー：不要
- HTTPSで配信し、HTML・JavaScript・CSS・GeoJSONが取得できることを確認
- ルート配置とサブフォルダ配置に対応。サブフォルダURLは末尾に `/` を付ける
- アプリ内の独自ルーティングはないため、SPAリライトルールは不要
- Viteのpreviewは確認用であり、本番サーバーとして運用しない

## 公開後の確認

地図画像・バス停・7種類の施設、名前検索、種類の表示切替、出典説明ページ、データリンクを確認します。検索結果を選んだ時は位置だけが表示され、拡大時のバスアイコンまたは重なる登録の選択肢から1地点を選ぶと詳細・徒歩圏・施設が開くことを確認します。同名の別乗り場を原ID別に切り替えられること、施設詳細中も徒歩圏が残ること、住所が未登録の場合の表示、共有リンクも確認します。最初はindex.htmlとGeoJSONを長期キャッシュせず、データ更新時に古い版が残らないようにしてください。

地図タイルはOpenStreetMapの外部サービスです。通常表示だけで利用し、一括取得・先読み・オフライン保存は実装していません。利用が増える場合はタイル提供条件と配信基盤を改めて検討してください。

2026-09-08にGitHub Pagesへ公開し、公開URLで表示を確認済みです。URL：https://yyy-yuichi.github.io/bus-stop-compact-town/ 。独自ドメインは設定していません。

参考：[Vite公式の静的配置手順](https://vite.dev/guide/static-deploy.html)

