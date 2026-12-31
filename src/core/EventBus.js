/* Cross-system notifications only (build finished, resource gained,
   low-fuel warning...). System-internal calls stay direct imports;
   do not route ordinary function calls through the bus. */
export class EventBus {
  constructor(){ this.handlers = {}; }
  on(event, fn){
    (this.handlers[event] = this.handlers[event] || []).push(fn);
    return () => this.off(event, fn);
  }
  off(event, fn){
    const list = this.handlers[event];
    if(list) this.handlers[event] = list.filter(f => f !== fn);
  }
  emit(event, payload){
    const list = this.handlers[event];
    if(list) list.slice().forEach(fn => fn(payload));
  }
}
export const bus = new EventBus();
