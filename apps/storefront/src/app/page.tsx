const departments = ['Men', 'Women', 'Kids', 'Lifestyle'];
export default function HomePage() {
  return <main>
    <div className="announcement">A considered collection for everyday living</div>
    <header className="site-header">
      <a className="wordmark" href="/" aria-label="RAH BY RABENDA home">RAH <span>BY RABENDA</span></a>
      <nav aria-label="Main navigation">{departments.map((item) => <a key={item} href={`/collections/${item.toLowerCase()}`}>{item}</a>)}</nav>
      <div className="header-actions"><a href="/account">Account</a><a href="/cart">Bag (0)</a></div>
    </header>
    <section className="hero">
      <div className="hero-copy"><p className="eyebrow">THE EVERYDAY EDIT</p><h1>Made for the moments<br />that make you.</h1><p className="hero-description">Thoughtful pieces. Easy confidence. A little more meaning in the everyday.</p><a className="primary-link" href="/collections/new-arrivals">Explore the collection <span aria-hidden="true">↗</span></a></div>
      <div className="hero-art" role="img" aria-label="Abstract neutral editorial composition"><div className="art-sun" /><div className="art-panel art-panel-one" /><div className="art-panel art-panel-two" /><span className="art-caption">FORM / FUNCTION / FEELING</span></div>
    </section>
    <section className="departments"><div><p className="eyebrow">FIND YOUR RHYTHM</p><h2>Explore by department</h2></div><div className="department-list">{departments.map((item, index) => <a key={item} href={`/collections/${item.toLowerCase()}`}><span>0{index + 1}</span>{item}<span aria-hidden="true">↗</span></a>)}</div></section>
    <footer><span>RAH BY RABENDA</span><span>Thoughtfully considered. Everyday.</span><nav aria-label="Legal"><a href="/privacy">Privacy</a><a href="/cookies">Cookies</a><a href="/terms">Terms</a><a href="/shipping-returns">Shipping & returns</a><a href="/grievance">Grievance</a></nav><span>© {new Date().getFullYear()}</span></footer>
  </main>;
}
