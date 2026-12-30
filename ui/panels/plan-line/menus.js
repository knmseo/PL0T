/* The menus behind a chat's name: every chat, and the plans you can bring in from Prep. */
import { pickChat } from '../chat/chat.js';
import { planName } from '../chat/plan.js';
import { focusPrompt } from '../chat/refs.js';
import { T, chatNow } from '../chat/state.js';
import { drawTalk } from '../chat/talk.js';
import { chatsNow, progress } from './line.js';
import { importPlan, stepCount } from '../../prep/plan.js';
import { prepTitle, readyPlans, planTitle } from '../../prep/state.js';
import { api } from '../../shared/api.js';
import { esc } from '../../shared/dom.js';
import { openMenu } from '../../shared/menu.js';
import { complain, sure } from '../../shared/parts.js';
import { ago, num, w } from '../../shared/text.js';

/* The chat's name opens this: every chat, and the few things you can do with them */
export function chatMenu(x, y) {
  const c = chatNow();
  const l = chatsNow().slice(0, 40);
  const sign = (k) => (k === c ? '&gt;' : '&nbsp;');
  openMenu(x, y, [
    [
      'newChat',
      () => {
        pickChat(null);
        focusPrompt('chat');
      },
      '',
      `&nbsp; + ${w('newOne')}`,
    ],
    ...(readyPlans().length
      ? [['importPrep', () => setTimeout(() => prepMenu(x, y)), '', `&nbsp; ${w('importPrep')}`]]
      : []),
    ...(c
      ? [
          [
            'deleteChat',
            async () => {
              if (await sure(w(c.file ? 'pf_dropSure' : 'deleteChatSure')))
                api('dropChat', { chat: c.id }).catch(complain);
            },
            '',
            `&nbsp; ${w('deleteChat')}`,
          ],
        ]
      : []),
    ...(l.length ? [null] : []),
    ...l.map((k) => [
      '',
      () => {
        pickChat(k.id);
        T.stick = true;
        drawTalk();
      },
      '',
      `${sign(k)} ${esc(planName(k).slice(0, 70))} <small>${k.plan ? `${w('plan1').toLowerCase()} ${progress(k.plan)}, ` : ''}${ago(k.active || k.at)}</small>`,
    ]),
  ]);
}

/* Every plan in Prep. When a project has more than one, its name goes along. */
export const prepMenu = (x, y) =>
  openMenu(
    x,
    y,
    readyPlans()
      .slice(0, 16)
      .map(({ p, x: k }) => {
        const name = planTitle(p, k);
        const of = p.plans.length > 1 && name !== prepTitle(p) ? `${esc(prepTitle(p))}, ` : '';
        return [
          '',
          () => importPlan(`${p.id}:${k.id}`),
          '',
          `${esc(name)} <small>${of}${num(stepCount(k.plan), 'stepsN')}</small>`,
        ];
      }),
  );
