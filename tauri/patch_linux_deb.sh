#!/bin/sh
# 给 Tauri 生成的 deb 补上 Linux 桌面规范要求的东西。
#
# 三件事：
#   1. Package 名 ASCII 化 —— Tauri 拿中文 productName 当 Package 字段，
#      dpkg 要求以字母或数字开头，原样打包会直接安装失败。
#   2. desktop 文件名 ASCII 化并补 Categories —— AppStream 的 launchable
#      要指向一个 .desktop，而 appimagetool 按 desktop basename 推断
#      appdata 路径，中文文件名会让两边的 ID 对不上。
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
DESKTOP="$DESKTOP_DIR/$SLUG.desktop"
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
# <id> 必须与文件名一致且是反向 DNS；launchable 指向上面那个 desktop。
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
  <launchable type="desktop-id">$SLUG.desktop</launchable>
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
  || { echo "❌ desktop 文件名未改成 $SLUG.desktop" >&2; exit 1; }
grep -Eq '^Categories=[A-Za-z]' "$DESKTOP" \
  || { echo "❌ desktop Categories 为空" >&2; exit 1; }
[ -f "$META_DIR/$APP_ID.appdata.xml" ] \
  || { echo "❌ AppStream 元数据缺失" >&2; exit 1; }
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
