import { autoLinkParts } from '@kb/shared';
import { Link, useLocation } from './router';
import { can, useSession } from './session';

/**
 * Text, ve kterém se zmínky o stránkách aplikace („Správa → Tajné údaje“, „v osobním nastavení“) stanou odkazy.
 * Na stránky Správy se odkazuje jen správci; na stránku, kde čtenář právě je, se neodkazuje.
 */
export function AutoLink({ text }: { text: string }) {
  const { path } = useLocation();
  const { me } = useSession();
  const admin = can(me, 'nastaveni.globalni');
  const parts = autoLinkParts(text);
  if (parts.every((p) => typeof p === 'string')) return <>{text}</>;
  return (
    <>
      {parts.map((p, i) =>
        typeof p === 'string' || p.to === path || !me || (p.to.startsWith('/admin') && !admin) ? (
          typeof p === 'string' ? p : p.text
        ) : (
          <Link key={i} to={p.to} className="underline">
            {p.text}
          </Link>
        ),
      )}
    </>
  );
}
