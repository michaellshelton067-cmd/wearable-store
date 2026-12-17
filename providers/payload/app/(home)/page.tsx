import {Logo,Dashboard} from '../../RogerBrand'

export default function Home(){
  return <main className="roger-home">
    <Logo/>
    <Dashboard/>
    <a href="/admin">Open CMS <span aria-hidden="true">→</span></a>
    <p>Private drafts only. Publishing is disabled.</p>
  </main>
}
