import Link from "next/link";
import { Activity, ArrowRight, ArrowUpRight, Check, CheckCheck, ChevronRight, Clock3, Inbox, LifeBuoy, MessageSquare, ShieldCheck, Sparkles, Users, Zap } from "lucide-react";

const features = [
  { icon: Inbox, title: "Все обращения — в одном месте", text: "Собирайте запросы клиентов в понятную очередь. Статусы и приоритеты помогают сразу увидеть, что требует внимания." },
  { icon: Users, title: "Команда работает слаженно", text: "Назначайте ответственных, делитесь внутренними заметками и держите контекст диалога рядом." },
  { icon: Activity, title: "Понимайте, что происходит", text: "Следите за нагрузкой, активностью команды и динамикой обращений на общей панели." },
];

export default function Landing() {
  return <main className="landing">
    <header className="landing-nav">
      <Link href="/" className="landing-brand"><span className="landing-brand-mark"><LifeBuoy size={19}/></span><span>support<span>flow</span></span></Link>
      <nav><a href="#features">Возможности</a><a href="#workflow">Как это работает</a></nav>
      <div className="landing-nav-actions"><Link className="landing-login" href="/login">Войти</Link><Link className="landing-nav-cta" href="/login?mode=signup">Начать бесплатно <ArrowUpRight size={15}/></Link></div>
    </header>

    <section className="landing-hero">
      <div className="landing-hero-copy">
        <div className="landing-eyebrow"><span/> ПОДДЕРЖКА, КОТОРАЯ ДЕРЖИТ ВСЁ ПОД КОНТРОЛЕМ</div>
        <h1>Хороший сервис начинается с <em>порядка.</em></h1>
        <p>SupportFlow помогает команде не терять обращения, видеть важное и отвечать клиентам с пониманием контекста — без хаоса в чатах и таблицах.</p>
        <div className="landing-hero-actions"><Link href="/login?mode=signup" className="landing-primary">Попробовать SupportFlow <ArrowRight size={16}/></Link><a href="#features" className="landing-secondary">Посмотреть возможности <ChevronRight size={15}/></a></div>
        <div className="landing-trust"><span><Check size={14}/> Единое пространство для команды</span><span><Check size={14}/> Понятная очередь обращений</span></div>
      </div>
      <div className="landing-preview-wrap">
        <div className="landing-glow"/>
        <div className="landing-preview">
          <div className="preview-top"><div className="preview-brand"><span><LifeBuoy size={13}/></span> supportflow</div><div className="preview-user"><i/> Рабочее пространство</div></div>
          <div className="preview-body">
            <aside className="preview-side"><b>РАБОЧЕЕ ПРОСТРАНСТВО</b><span className="active"><Inbox size={13}/> Обзор</span><span><MessageSquare size={13}/> Тикеты</span><span><Users size={13}/> Клиенты</span><span><Activity size={13}/> Аналитика</span></aside>
            <div className="preview-main">
              <div className="preview-heading"><div><small>ПОНЕДЕЛЬНИК, 9:41</small><strong>Доброе утро, команда</strong><p>Вот что происходит в поддержке сегодня.</p></div><span>Обзор</span></div>
              <div className="preview-stats"><div><small>Открытые обращения</small><b>24</b><i>Требуют внимания</i></div><div><small>В работе</small><b>08</b><i>Назначены команде</i></div><div><small>Решено сегодня</small><b>16</b><i>За текущий день</i></div></div>
              <div className="preview-lower"><div className="preview-tickets"><div className="preview-section-title">Последние обращения <span>Все обращения ↗</span></div><div className="preview-ticket"><i className="ticket-avatar violet">АК</i><div><b>Не удаётся войти в аккаунт</b><small>Анна К. · 4 минуты назад</small></div><label className="p-urgent">Срочный</label></div><div className="preview-ticket"><i className="ticket-avatar blue">МП</i><div><b>Вопрос по оплате тарифа</b><small>Максим П. · 18 минут назад</small></div><label className="p-normal">Обычный</label></div><div className="preview-ticket"><i className="ticket-avatar green">ЕС</i><div><b>Подключение нового сотрудника</b><small>Елена С. · 32 минуты назад</small></div><label className="p-low">Низкий</label></div></div><div className="preview-activity"><div className="preview-section-title">Команда сегодня</div><div className="preview-avatars"><i>АК</i><i>МП</i><i>ЕС</i><i>+2</i></div><p><Zap size={12}/> Обновления появляются в общей ленте</p><div className="preview-progress"><span/><span/><span/><span/><span/></div><small>Работа команды — на виду</small></div></div>
            </div>
          </div>
          <div className="preview-bottom"><span><i/> Синхронизация активна</span><span>SUPPORTFLOW WORKSPACE</span></div>
        </div>
        <div className="landing-float-card"><span><CheckCheck size={16}/></span><div><b>Ничего не потеряно</b><small>Обращения и ответы в одном потоке</small></div></div>
      </div>
      <div className="landing-hero-orbit orbit-one"/><div className="landing-hero-orbit orbit-two"/>
    </section>

    <section className="landing-strip"><div><strong>Меньше переключений</strong><span>Вся работа рядом</span></div><i/><div><strong>Больше ясности</strong><span>Приоритеты и статусы</span></div><i/><div><strong>Одна команда</strong><span>Общий контекст</span></div><i/><div><strong>Понятная картина</strong><span>Активность и аналитика</span></div></section>

    <section className="landing-section" id="features">
      <div className="landing-section-heading"><div className="landing-eyebrow">ПРОДУМАНО ДЛЯ ЕЖЕДНЕВНОЙ РАБОТЫ</div><h2>Поддержка становится <em>понятнее.</em></h2><p>Не ещё один сложный инструмент. Рабочее пространство, в котором легко разобраться и удобно работать каждый день.</p></div>
      <div className="landing-feature-grid">{features.map(({icon:Icon,title,text},i)=><article className="landing-feature" key={title}><div className="landing-feature-icon"><Icon size={19}/></div><span className="landing-feature-number">0{i+1}</span><h3>{title}</h3><p>{text}</p><div className="landing-feature-line"/></article>)}</div>
    </section>

    <section className="landing-workflow" id="workflow"><div className="workflow-copy"><div className="landing-eyebrow">ПРОСТОЙ РАБОЧИЙ ПРОЦЕСС</div><h2>От первого сообщения до <em>решения.</em></h2><p>Каждое обращение проходит понятный путь. Команда видит, кто отвечает, что уже сделано и какой следующий шаг.</p><Link href="/login?mode=signup" className="landing-text-link">Создать рабочее пространство <ArrowRight size={15}/></Link></div><div className="workflow-steps"><div><span>01</span><div><b>Примите обращение</b><p>Запрос попадает в общую очередь и не теряется между каналами.</p></div><Inbox size={18}/></div><div><span>02</span><div><b>Назначьте ответственного</b><p>Выберите исполнителя и приоритет, чтобы у задачи был владелец.</p></div><Users size={18}/></div><div><span>03</span><div><b>Доведите до результата</b><p>Обсудите детали, ответьте клиенту и обновите статус.</p></div><CheckCheck size={18}/></div></div></section>

    <section className="landing-demo-access" aria-label="Доступ к демо-аккаунту">
      <div><div className="landing-eyebrow">ПОПРОБУЙТЕ ДЕМО</div><h2>Посмотрите SupportFlow изнутри</h2><p>Войдите в демонстрационное рабочее пространство с примерами клиентов, команды и обращений.</p></div>
      <div className="landing-demo-credentials"><span>Логин <b>user</b></span><span>Пароль <b>supportflow</b></span><Link href="/login">Открыть демо <ArrowRight size={15}/></Link></div>
    </section>

    <section className="landing-cta"><div className="landing-cta-icon"><Sparkles size={20}/></div><div><div className="landing-eyebrow">ВАША КОМАНДА ГОТОВА К ПОРЯДКУ?</div><h2>Сделайте поддержку частью хорошего впечатления.</h2><p>Начните с рабочего пространства, которое растёт вместе с вашей командой.</p></div><Link href="/login?mode=signup">Начать работу <ArrowRight size={16}/></Link></section>
  </main>;
}
