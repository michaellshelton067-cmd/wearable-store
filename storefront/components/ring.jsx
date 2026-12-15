export default function Ring({product,large=false,artwork}){
 const image=<div className={'ring-art'+(large?' large':'')} role="img"
  aria-label={artwork?.alt??('Schematic ring illustration, '+product.name+' finish')}
  data-view={artwork?.view??'angled'} style={{'--tone':product.color,'--dark':product.dark}}>
  <div className="ring"><div className="ring-inner"/></div>
 </div>;
 return artwork?.caption?<figure className="product-media">{image}<figcaption>{artwork.caption}</figcaption></figure>:image;
}
