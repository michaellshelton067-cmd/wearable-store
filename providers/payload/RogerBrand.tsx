export function Icon(){
  return <svg className="roger-icon" width="100%" height="100%" viewBox="0 0 36 36" aria-hidden="true">
    <defs><linearGradient id="roger-ink" x1="0%" y1="0%" x2="100%" y2="85%">
      <stop stopColor="#6d32e7"/><stop offset=".44" stopColor="#da11c7"/>
      <stop offset=".72" stopColor="#f63665"/><stop offset="1" stopColor="#ff8817"/>
    </linearGradient></defs>
    <path fill="url(#roger-ink)" fillRule="evenodd" d="M3 33V4Q3 2 5 2H20A11 11 0 0 1 24 23L33 34H22L11 19V33ZM11 10V16H20A3 3 0 0 0 20 10Z"/>
  </svg>
}

export function Logo(){
  return <div className="roger-brand"><Icon/>rogercms</div>
}

export function Dashboard({home=false}:{home?:boolean}={}){
  return <header className="roger-heading">
    <div>
      <div className="roger-identity"><strong>rogercms</strong> <span>Rogercms.com</span></div>
      <h1>Content <span>workspace</span></h1>
      <p>Manage page metadata, brand settings and team access.</p>
    </div>
    {!home&&<nav aria-label="Content tools" className="roger-tools">
      <a href="/admin/globals/brand-settings">Brand settings</a>
      <a href="/admin/collections/seo-pages/create"><span aria-hidden="true">+</span> New SEO page</a>
    </nav>}
  </header>
}

export function LoginIntro(){
  return <header className="roger-heading"><div>Rogercms.com</div>
    <h1>Editor <span>sign in</span></h1>
  </header>
}
