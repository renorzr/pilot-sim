// Failures retain their complete deterministic context; successful flight traces
// are opt-in. The timing reporter still receives all pass/fail duration events.
export function flightDiagnostic(test,details,check){
 try{check();}catch(error){test.diagnostic(JSON.stringify(details));throw error;}
 if(process.env.PILOT_TEST_TRACE==='1')test.diagnostic(JSON.stringify(details));
}
