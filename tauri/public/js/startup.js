startEntryFx();
/* ═══════ 启动：同步首页路由状态并垫出历史条目 ═══════
 * HTML 默认把 #welcome 设为 active，但 Router._current 还是 null、history 也
 * 没有条目。安卓 WebView 的返回回调在 canGoBack() 为 false 时会直接结束
 * Activity，于是首次按返回键/侧滑退出根本不经过 popstate，既没有退出确认，
 * 也不会在首页弹出「退出应用」。先补上欢迎页状态，再按页面导航相同的约定
 * 垫两条 #welcome，让返回键/侧滑始终走统一的 popstate 逻辑。
 */
function initRouterHistory(){
  Router._current = 'welcome';
  Router._prev = null;
  Router._stack = ['welcome'];
  if (location.hash !== '#welcome') {
    history.replaceState(null, '', '#welcome');
  }
  history.pushState(null, '', '#welcome');
  history.pushState(null, '', '#welcome');
}
initRouterHistory();
setTimeout(maybeAutoTutorial,1500);
