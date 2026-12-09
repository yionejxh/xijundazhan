import type { CampaignRule } from './types';

export interface CampaignChapter {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  rule: CampaignRule;
  ruleName: string;
  ruleDescription: string;
  processes: string[];
}

export const campaignChapters: CampaignChapter[] = [
  {
    id: 'chapter-01', number: 1, title: '初生菌域', subtitle: '从第一根菌丝开始建立战线',
    rule: 'classic', ruleName: '基础战术', ruleDescription: '连接、输送、切断与夺取，逐步掌握菌丝战。',
    processes: ['初次接触', '前线增援', '双路扩散', '菌域决战'],
  },
  {
    id: 'chapter-02', number: 2, title: '紫潮来袭', subtitle: '紫色菌群会更早发动进攻',
    rule: 'aggressive', ruleName: '紫潮突袭', ruleDescription: '敌方菌群更积极地选择目标，争夺前线速度。',
    processes: ['边境警报', '紫潮登陆', '侧翼失守', '反攻窗口'],
  },
  {
    id: 'chapter-03', number: 3, title: '孢子中继站', subtitle: '中立菌落会缓慢积累能量',
    rule: 'spores', ruleName: '孢子再生', ruleDescription: '中立菌落会自行生长，等待双方争夺并转化为补给站。',
    processes: ['静止孢子', '补给链路', '中继争夺', '孢子风暴'],
  },
  {
    id: 'chapter-04', number: 4, title: '膜盾堡垒', subtitle: '敌方菌落拥有额外防护层',
    rule: 'shields', ruleName: '膜盾', ruleDescription: '蓝白护膜会先吸收入侵能量；持续施压或切断补给来破盾。',
    processes: ['薄膜前哨', '双层防线', '堡垒走廊', '核心破盾'],
  },
  {
    id: 'chapter-05', number: 5, title: '营养脉冲', subtitle: '高速生长让每一步决策都更紧迫',
    rule: 'surge', ruleName: '高速代谢', ruleDescription: '菌落生长与菌丝伸展加快，扩张迅速但能量也更容易耗尽。',
    processes: ['脉冲觉醒', '快速扩张', '能量竞速', '洪流决战'],
  },
  {
    id: 'chapter-06', number: 6, title: '断链风暴', subtitle: '精准切断会造成更强的能量冲击',
    rule: 'cutwave', ruleName: '断链冲击', ruleDescription: '切断后流向目标一侧的能量更强，适合反击和抢夺。',
    processes: ['切断训练', '截击前线', '回收反攻', '风暴中心'],
  },
  {
    id: 'chapter-07', number: 7, title: '三色边境', subtitle: '红、紫、琥珀三支菌群互相争夺',
    rule: 'triad', ruleName: '三方混战', ruleDescription: '多支敌对菌群会互相进攻，借势抢占空出的战线。',
    processes: ['三方接壤', '红紫交锋', '琥珀侧击', '边境合围'],
  },
  {
    id: 'chapter-08', number: 8, title: '奇点深渊', subtitle: '围绕高能核心展开最后的菌域战争',
    rule: 'singularity', ruleName: '奇点中继', ruleDescription: '中央核心孢子生长更快；穿过核心的能量传输也会加速。',
    processes: ['深渊入口', '核心引力', '奇点争夺', '最终同化'],
  },
];
