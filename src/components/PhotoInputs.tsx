import { useT, type Key } from '../i18n';
import { shrink } from '../shrink';
import { useAction } from '../useAction';

interface Props { take: Key; failed?: Key; onPick: (jpeg: string) => Promise<void> }

/** Takes a photo or chooses a picture, and hands it over small. Says `failed` when onPick rejects. */
export function PhotoInputs({ take, failed, onPick }: Props) {
  const t = useT();
  const { busy, error, run } = useAction();
  async function pick(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = ''; // or picking the same picture again would do nothing
    if (!file) return;
    let jpeg = '';
    await run(async () => { jpeg = await shrink(file); }, 'photoUnreadable');
    if (jpeg) await run(() => onPick(jpeg), failed);
  }
  const input = (capture?: 'environment') =>
    <input type="file" accept="image/*" capture={capture} disabled={busy} onChange={e => void pick(e.target)} />;
  return (
    <>
      {/* Two, because some Android phones leave the camera out when a page asks for any picture. */}
      <label className="button">{t(take)}{input('environment')}</label>
      <label className="button quiet">{t('choosePhoto')}{input()}</label>
      {error && <p role="alert">{t(error)}</p>}
    </>
  );
}
