import { requestDialogClose } from '../ui/useModalDialog';

/**
 * Android's system Back: closes the top sheet or dialog the way its own close does (it may ask
 * first), otherwise goes back in history. Without a listener the plugin goes straight to history.
 */
export async function listenBack() {
  if (import.meta.env.MODE !== 'native') return;
  const { App } = await import('@capacitor/app');
  await App.addListener('backButton', ({ canGoBack }) => {
    if (!requestDialogClose() && canGoBack) history.back();
  });
}
