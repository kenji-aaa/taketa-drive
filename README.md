# 竹田ドライブ

大分県竹田市の城下町から玉来、馬背野・恵良原、荻までを、原寸大で走る3Dのドライブシミュレーターです。

## 遊び方

https://kenji-aaa.github.io/taketa-drive/ を開き、出発地を選びます。`main` にプッシュすると、数分でこのページにも反映されます。

手元で試すとき:

```
python -m http.server 8000
```

ブラウザで http://localhost:8000/ を開きます。`index.html` を直接開くだけでは動きません。3D表示の部品（three.js）と書体を読みこむため、ネット接続が必要です。

- PC: ↑ アクセル、↓ ブレーキ・バック、← → ハンドル、スペース サイドブレーキ、C 視点、T 時刻、M 地図、R 道路に戻す、N 音
- スマホ: 画面のハンドルとペダル
- ゲームパッドでも運転できます

出発地の「竹田駅から南部小学校へ」（約3.6km）は道案内つきです。曲がる場所と残りの距離が画面に、道順が地図の青い線で出ます。

## 中身

- `js/`: ゲーム本体。`main.js` から読みこみます
- `data/`: 地形・道路・建物のデータ。竹田が `data/` 直下、玉来が `tamarai/`、馬背野・恵良原が `naka/`、荻が `ogi/`
- `tex/`: 路面・壁・空・植物の画像

`terrain.png`、`mid_h.png`、`far_h.png` は、色がそのまま標高の数値です。再圧縮、色の変換、縮小をすると地形がこわれます。

## 素材の出典

- 道路・鉄道（竹田の中心部）: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)（ODbL）
- 玉来〜荻の道路・鉄道、全域の標高・写真・建物・道路縁: 出典 国土地理院ウェブサイト（https://maps.gsi.go.jp/development/ichiran.html ）。地理院タイルを加工して作成したもので、国土地理院が作成したものではありません
- 路面・壁・空・植物の素材: [Poly Haven](https://polyhaven.com/)（CC0）
- 駅・国道57号・大鳥居・警察署・消防署・郵便局・花水月などの外観: [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Taketa,_Oita) の写真（そらみみ CC BY-SA 4.0、Yasu CC BY-SA 3.0、inunami CC BY 2.0）を見て作った近似です。写真そのものは入っていません

建物の高さと外観、店の看板の色と形、樹木、電柱の位置は推定です。

`data/` の地図データを別の作品や配布物に使うときは、国土地理院の利用手続きが要る場合があります。https://www.gsi.go.jp/LAW/2930-index.html で確認してください。
