export function DispatchWarning({status}){
 if(status.available)return null;
 return <p className="dispatch-warning" role="status">
  {status.iata&&<>{status.takeoff?'起飞跑道':'着陆跑道'} {status.iata} {status.runway} · </>}
  {status.model&&<>{status.model.toUpperCase()} · </>}{status.reason}
 </p>;
}
