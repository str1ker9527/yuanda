ObjC.import('Vision');
ObjC.import('Foundation');
function run(argv){
  const request=$.VNRecognizeTextRequest.alloc.init;
  request.recognitionLevel=0;
  request.recognitionLanguages=$(['zh-Hans','en-US']);
  request.usesLanguageCorrection=true;
  const handler=$.VNImageRequestHandler.alloc.initWithDataOptions($.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile,$.NSDictionary.alloc.init);
  const err=Ref();
  if(!handler.performRequestsError($([request]),err)) throw Error(ObjC.unwrap(err[0].localizedDescription));
  const results=request.results,lines=[];
  for(let i=0;i<results.count;i++){
    const item=results.objectAtIndex(i), candidate=item.topCandidates(1).firstObject;
    lines.push([ObjC.unwrap(candidate.string),candidate.confidence, item.boundingBox]);
  }
  return JSON.stringify(lines);
}
