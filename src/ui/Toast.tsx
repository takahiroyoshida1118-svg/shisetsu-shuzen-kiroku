// 画面下に数秒だけ出る小さなお知らせ（「登録しました」など）
import { useEffect, useState } from 'preact/hooks';

let setter: ((msg: string | null) => void) | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

export function showToast(message: string) {
  setter?.(message);
  clearTimeout(timer);
  timer = setTimeout(() => setter?.(null), 2500);
}

export function Toast() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    setter = setMsg;
    return () => void (setter = null);
  }, []);
  if (!msg) return null;
  return (
    <div class="toast" role="status">
      {msg}
    </div>
  );
}
