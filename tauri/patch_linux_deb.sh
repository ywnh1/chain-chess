#!/bin/sh
# 给 Tauri 生成的 deb 补上 Linux 桌面规范要求的东西。
#
# 三件事：
#   1. Package 名 ASCII 化 —— Tauri 拿中文 productName 当 Package 字段，
#      dpkg 要求以字母或数字开头，原样打包会直接安装失败。
#   2. desktop 文件名改成反向 DNS 并补 Categories —— appimagetool 的规则是
#      「appdata 文件名 = desktop basename 把 .desktop 换成 .appdata.xml」，
#      所以 desktop 必须叫 com.ywnh1.chainchess.desktop，才能和 appdata 对上。
#      中文文件名在 Linux 生态里也到处是坑。
#   3. 写 AppStream 元数据 —— 缺它时 appimagetool 会报
#      "AppStream upstream metadata is missing"。
#
# 只做这三件事，其余内容原样保留。CI 与 build.sh 共用本脚本，
# 避免本地产物和 CI 产物在这几条规范上分叉。
#
# 用法：
#   patch_linux_deb.sh <解包目录> <版本号>       就地打补丁（调用方自己打包）
#   patch_linux_deb.sh <deb 路径> <版本号> [目录] 解包→打补丁→重新打包
#
# GUI 二进制替换不在这里：那是「Tauri 挑错 bin」的产物修正，与桌面规范无关。
set -eu

TARGET=${1:?用法: patch_linux_deb.sh <deb|目录> <version> [outdir]}
VERSION=${2:?缺少版本号}
OUTDIR=${3:-}
APP_ID=com.ywnh1.chainchess
# Package 名是 dpkg 的字段，与 desktop/appdata 的文件名无关，保持短名。
SLUG=chain-chess
# appstreamcli 对缺日期的 release 会提示。可用环境变量固定日期以保持产物可复现。
RELEASE_DATE=${RELEASE_DATE:-$(date -u +%F)}

TMP=""
if [ -d "$TARGET" ]; then
  ROOT=$TARGET
else
  [ -f "$TARGET" ] || { echo "❌ 找不到 deb: $TARGET" >&2; exit 1; }
  TMP=$(mktemp -d)
  trap 'rm -rf "$TMP"' EXIT
  dpkg-deb -R "$TARGET" "$TMP" 2>/dev/null || dpkg-deb -R "$TARGET" "$TMP"
  ROOT=$TMP
fi

# ── 1. Package 名 ──
sed -i "s/^Package: .*/Package: $SLUG/" "$ROOT/DEBIAN/control"

# ── 2. desktop 文件名与 Categories ──
DESKTOP_DIR="$ROOT/usr/share/applications"
DESKTOP="$DESKTOP_DIR/$APP_ID.desktop"
if [ -d "$DESKTOP_DIR" ]; then
  OLD=$(ls -1 "$DESKTOP_DIR"/*.desktop 2>/dev/null | head -1 || true)
  if [ -n "$OLD" ] && [ "$OLD" != "$DESKTOP" ]; then
    mv "$OLD" "$DESKTOP"
  fi
  if [ -f "$DESKTOP" ]; then
    # Categories 空着会让桌面环境归到「其他」，AppStream 也要求非空。
    if grep -q '^Categories=' "$DESKTOP"; then
      sed -i 's/^Categories=.*/Categories=Game;BoardGame;/' "$DESKTOP"
    else
      sed -i '/^\[Desktop Entry\]/a Categories=Game;BoardGame;' "$DESKTOP"
    fi
  fi
fi

# ── 3. AppStream 元数据 ──
# 文件名必须与 desktop 同名（见文件头的 appimagetool 规则），<id> 用反向 DNS。
# 三者一致：$APP_ID.desktop / $APP_ID.appdata.xml / <id>$APP_ID</id>
META_DIR="$ROOT/usr/share/metainfo"
mkdir -p "$META_DIR"
cat > "$META_DIR/$APP_ID.appdata.xml" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<component type="desktop-application">
  <id>$APP_ID</id>
  <name>连锁棋</name>
  <summary>基于连锁反应规则的多人棋盘策略游戏</summary>
  <metadata_license>MIT</metadata_license>
  <project_license>MIT</project_license>
  <description>
    <p>连锁棋是基于 Chain Reaction 玩法的多人棋盘策略游戏。棋子累积到阈值会向四个方向爆炸并转化相邻格子，支持人与 AI、本地多人以及局域网联机对战。</p>
  </description>
  <launchable type="desktop-id">$APP_ID.desktop</launchable>
  <url type="homepage">https://github.com/ywnh1/chain-chess</url>
  <developer id="com.ywnh1">
    <name>ywnh1</name>
  </developer>
  <categories>
    <category>Game</category>
    <category>BoardGame</category>
  </categories>
  <content_rating type="oars-1.1">
    <content_attribute id="violence-cartoon">none</content_attribute>
  </content_rating>
  <releases>
    <release version="$VERSION" date="$RELEASE_DATE"/>
  </releases>
</component>
EOF

# ── 自检：补丁必须真的生效。这些一旦静默失效，appimagetool 只会打一条
#    annotation 就继续出包，产物看着正常但桌面环境认不出来。
grep -q "^Package: $SLUG$" "$ROOT/DEBIAN/control" \
  || { echo "❌ Package 名未改成 $SLUG" >&2; exit 1; }
[ -f "$DESKTOP" ] \
  || { echo "❌ desktop 文件名未改成 $APP_ID.desktop" >&2; exit 1; }
grep -Eq '^Categories=[A-Za-z]' "$DESKTOP" \
  || { echo "❌ desktop Categories 为空" >&2; exit 1; }
[ -f "$META_DIR/$APP_ID.appdata.xml" ] \
  || { echo "❌ AppStream 元数据缺失" >&2; exit 1; }
# appimagetool 的硬规则：appdata 文件名 = desktop basename 换后缀。
# 名字对不上它就不认这份元数据，只打一条 annotation 然后继续出包。
_APPIMAGE_EXPECTED="$(basename "$DESKTOP" .desktop).appdata.xml"
[ "$_APPIMAGE_EXPECTED" = "$(basename "$META_DIR/$APP_ID.appdata.xml")" ] \
  || { echo "❌ desktop 与 appdata 文件名不匹配（appimagetool 要求 $_APPIMAGE_EXPECTED）" >&2; exit 1; }
# launchable 指向的 desktop 必须真实存在，否则应用商店和桌面环境都找不到程序
_LAUNCH=$(sed -n 's:.*<launchable type="desktop-id">\(.*\)</launchable>.*:\1:p' "$META_DIR/$APP_ID.appdata.xml")
[ -f "$DESKTOP_DIR/$_LAUNCH" ] \
  || { echo "❌ launchable 指向不存在的 desktop: ${_LAUNCH:-（空）}" >&2; exit 1; }

# ── 打包（仅 deb 模式）──
if [ -z "$TMP" ]; then
  echo "已就地补充桌面元数据: $ROOT"
  exit 0
fi

OUT=$TARGET
[ -n "$OUTDIR" ] && { mkdir -p "$OUTDIR"; OUT="$OUTDIR/$(basename "$TARGET")"; }
dpkg-deb -b "$ROOT" "$OUT" >/dev/null 2>&1 || dpkg-deb -b "$ROOT" "$OUT"
echo "已补充桌面元数据: $OUT"
