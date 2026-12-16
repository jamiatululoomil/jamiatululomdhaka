import s from "./home.module.css";
export const Arrow = () => <i className={s.arrow} aria-hidden="true">→</i>;
export const Head = ({ tag, title, children }) => (
  <div className={s.head} data-reveal>
    <div><span className={s.tag}>{tag}</span><h2>{title}</h2></div>
    {children}
  </div>
);
