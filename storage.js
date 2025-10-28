export const Storage = {
  loadProducts(){
    try{ return JSON.parse(localStorage.getItem('products')||'[]'); }catch{ return []; }
  },
  saveProducts(arr){
    try{ localStorage.setItem('products', JSON.stringify(arr||[])); }catch{}
  },
  loadInvoices(){
    try{ return JSON.parse(localStorage.getItem('invoices')||'[]'); }catch{ return []; }
  },
  saveInvoices(arr){
    try{ localStorage.setItem('invoices', JSON.stringify(arr||[])); }catch{}
  },
  resetAll(){
    try{
      localStorage.removeItem('products');
      localStorage.removeItem('invoices');
    }catch{}
  }
};