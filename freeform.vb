' Appended to model.vb for validated freeform jobs only.
Module Freeform
    Private uf As UFSession
    Private part As Part
    Private data As StreamReader
    Private current As String = "initialization"

    Function readLineParts() As String()
        Return data.ReadLine().Split(" "c)
    End Function
    Function vals(ByVal v As String()) As Double()
        Return Array.ConvertAll(v,Function(a) Double.Parse(a,CultureInfo.InvariantCulture))
    End Function
    Function knots(n As Integer,k As Integer) As Double()
        Dim arr(n+k-1) As Double
        For i As Integer=0 To arr.Length-1
            arr(i)=Math.Max(0.0,Math.Min(1.0,(i-k+1)/CDbl(n-k+1)))
        Next
        Return arr
    End Function
    Function patch() As Tag
        Dim dims() As String=readLineParts()
        Dim n As Integer=CInt(dims(0))
        Dim m As Integer=CInt(dims(1))
        Dim ku As Integer=Math.Min(n,4)
        Dim kv As Integer=Math.Min(m,4)
        Dim poles() As Double=vals(readLineParts())
        Dim surf As Tag=Tag.Null
        Dim kf,pf As Integer
        uf.Modl.CreateBsurf(n,m,ku,kv,knots(n,ku),knots(m,kv),poles,surf,kf,pf)
        Dim typ,subtyp As Integer
        uf.Obj.AskTypeAndSubtype(surf,typ,subtyp)
        If typ=70 AndAlso subtyp=2 Then
            Dim par As Tag
            uf.Modl.AskFaceBody(surf,par)
            Return par
        End If
        If typ<>70 Then Return getbody(surf)
        Return surf
    End Function
    Function sewSolid() As Tag
        Dim target() As Tag={patch()}
        Dim tools(4) As Tag
        For j As Integer=0 To 4
            tools(j)=patch()
        Next
        uf.Modl.SetBodyTypePref(5601)
        Dim sew As Features.SewBuilder=part.Features.CreateSewBuilder(Nothing)
        Try
            sew.Tolerance=0.001
            sew.Type=Features.SewBuilder.Types.Sheet
            sew.TargetBodies.Add(CType(Utilities.NXObjectManager.Get(target(0)),Body))
            For Each tool As Tag In tools
                sew.ToolBodies.Add(CType(Utilities.NXObjectManager.Get(tool),Body))
            Next
            Return getbody(sew.CommitFeature().Tag)
        Finally
            sew.Destroy()
        End Try
    End Function
    Function getbody(ft As Tag) As Tag
        Dim b As Tag=Tag.Null
        uf.Modl.AskFeatBody(ft,b)
        Return b
    End Function
    Sub mark(b As Tag, nm As String, col As String)
        Dim rgb As Double()=vals(col.Split(","c))
        Dim idx As Integer
        uf.Disp.AskClosestColor(0,rgb,1,idx)
        uf.Obj.SetColor(b,idx)
        Dim faces() As Tag=Nothing
        uf.Modl.AskBodyFaces(b,faces)
        For Each ft As Tag In faces
            uf.Obj.SetColor(ft,idx)
        Next
        uf.Obj.SetName(b,nm)
        Dim feats() As Tag=Nothing
        uf.Modl.AskBodyFeats(b,feats)
        If feats.Length>0 Then uf.Obj.SetName(feats(feats.Length-1),nm)
    End Sub

    Public Sub Build(p As Part, folder As String)
        part=p
        uf=UFSession.GetUFSession()
        Try
            Using reader As New StreamReader(Path.Combine(folder,"shape.dat"))
                data=reader
                generate(folder)
            End Using
        Catch ex As Exception
            Throw New Exception(current & ": " & ex.Message,ex)
        End Try
        p.ModelingViews.WorkView.RenderingStyle=View.RenderingStyleType.Shaded
        p.ModelingViews.WorkView.Orient(View.Canned.Isometric,View.ScaleAdjustment.Fit)
    End Sub

    Private Sub generate(folder As String)
        Dim groups As New Dictionary(Of String,Tag)(StringComparer.OrdinalIgnoreCase)
        Dim sheets As New List(Of String)
        While Not data.EndOfStream
            Dim cmd As String()=readLineParts()
            Dim action As String=cmd(0)
            Dim nm As String=cmd(1)
            current=action & " " & nm
            Dim b As Tag=Tag.Null
            Dim feat As Tag=Tag.Null
            Select Case action
            Case "skin"
                b=sewSolid()
            Case "surface"
                b=patch()
                sheets.Add(nm)
            Case "cylinder"
                uf.Modl.CreateCyl1(FeatureSigns.Nullsign,vals(readLineParts()),cmd(3),cmd(4),vals(readLineParts()),feat)
                b=getbody(feat)
            Case "block"
                uf.Modl.CreateBlock1(FeatureSigns.Nullsign,vals(readLineParts()),readLineParts(),feat)
                b=getbody(feat)
            Case "round"
                Dim edges() As Tag=Nothing
                uf.Modl.AskBodyEdges(groups(nm),edges)
                uf.Modl.CreateBlend(cmd(3),edges,0,0,0,0.001,feat)
                b=getbody(feat)
            Case "cut"
                Dim nb As Integer
                Dim out() As Tag=Nothing
                uf.Modl.SubtractBodies(groups(nm),groups(cmd(3)),nb,out)
                groups.Remove(nm)
                groups.Remove(cmd(3))
                If nb<>cmd.Length-4 Then Throw New Exception("Expected " & (cmd.Length-4) & " cut results, got " & nb)
                For i As Integer=0 To nb-1
                    groups(cmd(4+i))=out(i)
                    mark(out(i),cmd(4+i),cmd(2))
                Next
                Continue While
            Case Else
                Throw New Exception("Unexpected feature")
                Continue While
            End Select
            groups(nm)=b
            mark(b,nm,cmd(2))
        End While
        current="geometry checks"
        Using report As New StreamWriter(Path.Combine(folder,"checks.txt"))
            For Each pair As KeyValuePair(Of String,Tag) In groups
                Dim t As Tag=pair.Value
                Dim bodyObj As Body=CType(Utilities.NXObjectManager.Get(t),Body)
                If bodyObj.IsSolidBody = sheets.Contains(pair.Key) Then Throw New Exception("Wrong body type: " & pair.Key)
                Dim nf As Integer
                Dim faults() As Integer=Nothing
                Dim owners() As Tag=Nothing
                uf.Modl.AskBodyConsistency(t,nf,faults,owners)
                If nf>0 Then Throw New Exception(pair.Key & " consistency fault " & faults(0))
                Dim pt(2),dr(2,2),dd(2) As Double
                uf.Modl.AskBoundingBoxExact(t,Tag.Null,pt,dr,dd)
                report.WriteLine(String.Format(CultureInfo.InvariantCulture,"{0} min={1:F4},{2:F4},{3:F4} size={4:F4},{5:F4},{6:F4}",pair.Key,pt(0),pt(1),pt(2),dd(0),dd(1),dd(2)))
                If sheets.Contains(pair.Key) Then Continue For
                For Each other As KeyValuePair(Of String,Tag) In groups
                    If String.CompareOrdinal(pair.Key,other.Key)>=0 OrElse sheets.Contains(other.Key) Then Continue For
                    Dim result(0) As Integer
                    uf.Modl.CheckInterference(t,1,New Tag(){other.Value},result)
                    If result(0)=1 Then report.WriteLine("INTERFERENCE " & pair.Key & " " & other.Key)
                Next
            Next
        End Using
    End Sub
End Module
